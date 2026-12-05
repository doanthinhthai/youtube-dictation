import { projectUrl, publishableKey } from './config.js';
import { escapeHTML } from './core.js';
import { connectAccount } from './account.js';
import { createOnlineSession } from './online-session.js';
import { isWholeLesson } from './lesson-input.js';
import { showLessonForm } from './lesson-form.js';
import { showTimingEditor } from './lesson-timing.js';
import { createYouTubeMedia } from './youtube-player.js';
import { scoreWholeInBackground } from './whole-score.js';
import { requireVocabularyBackup } from './vocabulary-backup.js';
import { createVocabularyCache } from './vocabulary-cache.js';
import { createLibraryAccess } from './vocabulary-library.js';
import { createReviewSessionStore } from './vocabulary-review-source.js';

const app = document.querySelector('#app');
const auth = await connectAccount(projectUrl, publishableKey);
const { client } = auth;
let session = auth.session;
auth.onSession = next => { session = next; };

const samples = fetch('/builtin.json').then(response => {
  if (!response.ok) throw new Error('Không tải được thư viện bài mẫu.');
  return response.json();
});

function accountPanel() {
  if (session) {
    const displayName = escapeHTML(auth.username || session.user.email || 'tài khoản Dicta');
    return '<section class="panel panel-pad"><h3>Tài khoản và đồng bộ</h3><p class="small muted">Đã đăng nhập với <b>' + displayName + '</b>. Tiến độ và bài cá nhân gắn với tài khoản của bạn.</p><button class="btn secondary" data-action="online-account">Quản lý tài khoản</button></section>';
  }
  return '<section class="panel panel-pad"><h3>Tài khoản và đồng bộ</h3><p class="small muted">Đăng nhập để mở bài cá nhân và đồng bộ tiến độ. Tiến độ khi luyện mẫu được lưu trên thiết bị này.</p><button class="btn primary" data-action="online-account">Đăng nhập</button></section>';
}

const lessonCache = new Map();
let recovering;
function requireData(response) {
  if (response.error) {
    const error = new Error('Chưa đồng bộ được dữ liệu.');
    error.code = response.error.code;
    throw error;
  }
  return response.data;
}

async function readPrivateLessons(owner) {
    recovering ??= privateRequest('/api/lessons/recover', 'POST', undefined, 'application/json', AbortSignal.timeout(4000))
      .catch(() => { recovering = null; });
    await recovering;
    const own = [];
    const limit = 100;
    for (let offset = 0; ; offset += limit) {
      const rows = requireData(await client.from('dicta_online_lessons')
        .select('lesson_id,lesson,audio_path,deleting').eq('user_id', owner)
        .order('lesson_id').range(offset, offset + limit - 1).abortSignal(AbortSignal.timeout(7000)));
      for (const row of rows) {
        if (!row.lesson?.segments?.length) continue;
        const part = ['1','2','3','4'].includes(String(row.lesson.part)) ? String(row.lesson.part) : '3';
        const youtubeId = /^[\w-]{11}$/.test(row.lesson.youtubeId || '') ? row.lesson.youtubeId : undefined;
        own.push({ ...row.lesson, id: row.lesson_id, part, youtubeId, media: '', deleting: row.deleting,
          kind: row.audio_path ? 'audio' : row.lesson.kind, custom: true });
        lessonCache.set(row.lesson_id, row.audio_path || row.lesson.media);
      }
      if (rows.length < limit) break;
    }
    return own;
}

function usableStorage(key) {
  try { return window[key]; }
  catch {
    const blocked = () => { throw new Error('Trình duyệt đang chặn bộ nhớ cục bộ.'); };
    return { length: 0, key: () => null, getItem: () => null, setItem: blocked, removeItem: blocked };
  }
}

const vocabularyCache = createVocabularyCache((() => {
  try { return window.indexedDB; } catch { return undefined; }
})());
let libraryCacheUnavailable = false;
const receiptListeners = new Map();
const reviewStore = createReviewSessionStore(vocabularyCache);

async function vocabularyRpc(name, parameters = {}, { signal, timeout = 10000 } = {}) {
  const owner = session?.user.id;
  if (!owner) throw new Error('Hãy đăng nhập để dùng kho từ vựng.');
  const deadline = AbortSignal.timeout(timeout);
  const abort = signal && AbortSignal.any ? AbortSignal.any([signal, deadline]) : signal ?? deadline;
  const result = await client.rpc(name, parameters).abortSignal(abort);
  if (session?.user.id !== owner) throw new Error('Phiên đăng nhập vừa thay đổi.');
  return requireData(result);
}

const vocabularyLibrary = createLibraryAccess({
  getOwner: () => session?.user.id,
  rpc: vocabularyRpc,
  cache: vocabularyCache,
  pendingOperations: owner => session?.user.id === owner ? account.pendingVocabulary() : [],
  onCacheFailure: () => {
    libraryCacheUnavailable = true;
    renderStatus();
  },
});

const account = createOnlineSession({
  accountStorage: usableStorage('localStorage'), tabStorage: usableStorage('sessionStorage'),
  vocabularyCache,
  onVocabularyCacheChange: () => renderStatus(),
  getAccountId: () => session?.user.id ?? null,
  readSamples: () => samples, readPrivateLessons,
  readRemoteState: async owner => {
    const result = await client.rpc('dicta_vocab_state').abortSignal(AbortSignal.timeout(9000));
    if (session?.user.id !== owner) throw new Error('Phiên đăng nhập vừa thay đổi.');
    if (result.error?.code !== 'PGRST202') {
      const data = requireData(result);
      if (data?.mode === 'rows') return { ...data, paged: await vocabularyLibrary.detect(owner) };
      return data;
    }
    return requireData(await client.from('dicta_online_state').select('value')
      .eq('user_id', owner).abortSignal(AbortSignal.timeout(7000)).maybeSingle())?.value || {};
  },
  readVocabulary: async owner => {
    const cards = [];
    let after = null;
    while (owner === session?.user.id) {
      const rows = requireData(await client.rpc('dicta_vocab_page', { p_after: after })
        .abortSignal(AbortSignal.timeout(9000)));
      cards.push(...rows);
      if (rows.length < 500) return cards;
      after = rows.at(-1).id;
    }
    throw new Error('Phiên đăng nhập vừa thay đổi.');
  },
  sendVocabulary: async (changes, owner) => {
    if (owner !== session?.user.id) return [];
    const paged = account.usesPagedVocabulary();
    const hasPatch = paged && changes.some(op => op.kind === 'content-patch');
    const name = hasPatch ? 'dicta_vocab_library_apply_patch'
      : paged ? 'dicta_vocab_library_apply' : 'dicta_vocab_apply';
    const receipts = await vocabularyRpc(name, { p_ops: changes });
    if (paged) await vocabularyLibrary.acknowledge(owner, changes, receipts);
    for (const receipt of receipts) for (const callback of receiptListeners.get(receipt.id) ?? []) callback(receipt);
    return receipts;
  },
  sendChanges: async (changes, owner) => {
    if (owner !== session?.user.id) return [];
    const accessToken = session.access_token;
    const response = await fetch(projectUrl + '/rest/v1/rpc/dicta_online_apply_progress', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { apikey: auth.key, Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_changes: changes }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      if (error?.code === '55000' && error.message === 'DICTA_RELOAD_VOCABULARY') {
        throw Object.assign(new Error('Kho từ vựng đã được chuyển.'), { code: error.message });
      }
      throw new Error('Chưa đồng bộ được tiến độ.');
    }
    return response.json();
  },
});

let storageStatus = 'ready';
let readsDegraded = false;
let retryTimer;
const statusCopy = {
  saving: 'Đang lưu…', synced: 'Đã đồng bộ', pending: 'Đã lưu trên máy, chờ đồng bộ',
  failed: 'Lưu thất bại. Hãy kiểm tra dữ liệu hoặc dung lượng trình duyệt.', local: 'Đã lưu trong tab này',
};
function bannerHTML() {
  const sync = storageStatus === 'degraded'
    ? '<p class="notice" role="status">Đồng bộ đang gián đoạn. <button class="text-btn" data-action="retry-online">Thử lại</button></p>' : '';
  const save = statusCopy[account.saveStatus()];
  const message = account.vocabularyNotice();
  const recovery = account.rejectedVocabulary().length
    ? ' <button class="text-btn" data-action="export-vocab-drafts">Tải bản nháp</button> <button class="text-btn" data-action="retry-online">Tải dữ liệu mới nhất</button>' : '';
  const status = save || message || recovery
    ? '<div class="notice" role="status">' + escapeHTML([save, message].filter(Boolean).join(' ')) + recovery + '</div>' : '';
  const cacheNotice = account.vocabularyCacheUnavailable() || libraryCacheUnavailable
    ? '<p class="notice" role="status">Bộ nhớ từ vựng ngoại tuyến đang không khả dụng. Khi có mạng, bạn vẫn có thể tải từ vựng từ máy chủ.</p>' : '';
  const guest = session && account.shouldOfferGuestImport()
    ? '<div class="notice"><p>Bạn muốn nhập từ vựng và tiến độ nghe trong tab này vào tài khoản?</p><button class="btn secondary" data-action="import-guest">Nhập dữ liệu</button> <button class="text-btn" data-action="decline-guest">Bỏ qua</button></div>'
    : !session && account.hasGuestProgress()
      ? '<div class="notice"><p>Đăng nhập để giữ từ vựng và tiến độ nghe trong tài khoản của bạn.</p><button class="btn secondary" data-action="online-account">Đăng nhập</button></div>' : '';
  return sync + status + cacheNotice + guest;
}

function renderStatus() {
  const target = document.querySelector('#online-status');
  if (target) target.innerHTML = bannerHTML();
}

async function flush() {
  clearTimeout(retryTimer);
  if (!session || !account.hasPending()) return;
  const saving = account.flushProgress();
  renderStatus();
  if (await saving) {
    storageStatus = readsDegraded ? 'degraded' : 'ready';
    renderStatus();
  } else {
    storageStatus = 'degraded';
    renderStatus();
  }
  if (account.hasPending()) retryTimer = setTimeout(flush, 10000);
}

function recordState(state, delay = 1500) {
  if (!account.recordState(state) || !session || !account.hasPending()) return;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(flush, delay);
}

function recordVocabulary(state) {
  try {
    const words = account.recordVocabulary(state);
    if (session && account.hasPending()) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(flush, 200);
    }
    return words;
  } finally { renderStatus(); }
}

async function commitVocabulary(operations) {
  if (!operations.length) return [];
  const seen = new Map();
  const receive = receipt => seen.set(receipt.id, receipt);
  for (const { id } of operations) {
    if (!receiptListeners.has(id)) receiptListeners.set(id, new Set());
    receiptListeners.get(id).add(receive);
  }
  try {
    account.recordVocabularyOperations(operations);
    renderStatus();
    if (navigator.onLine !== false) {
      await flush();
      if (!seen.size && account.hasPending()) await flush();
    }
    const rejected = new Map(account.rejectedVocabulary().filter(op => op.failure).map(op => [op.id, op.failure]));
    return operations.map(op => seen.get(op.id) ?? {
      id: op.id, cardId: op.cardId, status: rejected.get(op.id) ?? 'queued', version: (op.version ?? 0) + 1,
    });
  } finally {
    for (const { id } of operations) {
      const listeners = receiptListeners.get(id);
      listeners?.delete(receive);
      if (!listeners?.size) receiptListeners.delete(id);
    }
  }
}

async function exportVocabulary() {
  const owner = session?.user.id;
  if (!owner) throw new Error('Hãy đăng nhập để xuất bản sao từ vựng.');
  try {
    const backup = requireVocabularyBackup(await vocabularyRpc('dicta_vocab_export', {}, { timeout: 30000 }), owner);
    return { backup, hasLocalChanges: account.hasPending() || account.rejectedVocabulary().length > 0 };
  } catch (error) {
    if (error.code === 'PGRST202') throw new Error('Cơ sở dữ liệu chưa có chức năng xuất bản sao từ vựng.');
    throw error;
  }
}

function openLibraryReviewSnapshot(settings, { seed, today, signal }) {
  const rpc = settings.method === 'letters' ? 'dicta_vocab_letter_review_snapshot' : 'dicta_vocab_review_snapshot';
  return vocabularyRpc(rpc, {
    p_deck: settings.deckId, p_scope: settings.scope, p_order: settings.order, p_seed: seed, p_today: today,
  }, { timeout: 20000, signal });
}

async function privateRequest(route, method, body, mime = 'application/json', signal) {
  if (!session) throw new Error('Hãy đăng nhập để thêm hoặc quản lý bài riêng.');
  const owner = session.user.id;
  const result = await fetch(route, {
    method, body, signal, mode: 'same-origin', redirect: 'error',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': mime },
  });
  const data = await result.json().catch(() => ({}));
  if (session?.user.id !== owner) throw new Error('Phiên đăng nhập vừa thay đổi.');
  if (!result.ok) {
    const error = new Error(data?.error || 'Chưa xử lý được bài luyện.');
    error.status = result.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}

function checkVocabularySentence({ word, meaningVi, sentence }, { owner, signal }) {
  if (!owner || session?.user.id !== owner) throw new Error('Phiên đăng nhập vừa thay đổi.');
  const deadline = AbortSignal.timeout(20000);
  return privateRequest('/api/check-sentence', 'POST', JSON.stringify({ word, meaningVi, sentence }),
    'application/json', AbortSignal.any([signal, deadline]));
}

async function createPrivateLesson(draft, file) {
  const result = await privateRequest('/api/lessons', 'POST', JSON.stringify(draft));
  if (result.pending && file) {
    await privateRequest('/api/lessons/' + encodeURIComponent(draft.id) + '/audio', 'PUT', file, draft.audio.mime);
  }
  return { id: draft.id };
}

async function api(route, { method = 'GET', body } = {}) {
  if (route === '/api/status') return { online: true, ai: false, translation: false, models: {} };
  if (route === '/api/storage') return { mode: session ? 'supabase' : 'browser' };
  if (route === '/api/library') return session ? [...await samples, ...await readPrivateLessons(session.user.id)] : samples;
  if (route.startsWith('/api/lessons/') && ['DELETE', 'PATCH'].includes(method)) {
    return privateRequest(route, method, body);
  }
  throw new Error('Thao tác này không có trong bản online.');
}

const audioCache = new Map();
function mountYouTube(target, videoId) {
  const container = target.parentElement;
  const media = createYouTubeMedia(target, videoId);
  media.addEventListener('error', () => {
    let notice = container.querySelector('.youtube-error');
    if (!notice) {
      notice = document.createElement('p');
      notice.className = 'notice youtube-error';
      notice.setAttribute('role', 'status');
      container.append(notice);
    }
    notice.textContent = media.error?.message || 'Chưa phát được video YouTube.';
  });
  media.addEventListener('play', () => container.querySelector('.youtube-error')?.remove());
  return media;
}

async function prepareMedia(lesson) {
  if (lesson.deleting) throw new Error('Bài đang chờ xóa. Hãy thử xóa lại từ thư viện.');
  if (lesson.kind === 'youtube') return '';
  const path = lesson.custom ? lessonCache.get(lesson.id) : (lesson.originalMedia ??= lesson.media);
  if (typeof path !== 'string') throw new Error('Bài chưa có audio trên web.');
  const old = audioCache.get(path);
  if (old && old.expires > Date.now()) return old.url;
  let url, expires = Infinity;
  if (/^\/media\/builtin\/[\w.-]+$/.test(path)) {
    // Sample files are small. One local Blob also supports seeking on hosts without Range.
    const response = await fetch(path);
    if (!response.ok) throw new Error('Chưa tải được audio bài mẫu.');
    url = URL.createObjectURL(await response.blob());
  } else {
    const ownerPrefix = session?.user.id + '/';
    if (!session || !path.startsWith(ownerPrefix) || !/^[\w-]+\/[a-f0-9]{64}\.(m4a|mp3)$/.test(path)) {
      throw new Error('Audio riêng tư chưa sẵn sàng cho tài khoản này.');
    }
    const seconds = 3600;
    const data = requireData(await client.storage.from('dicta-online-audio').createSignedUrl(path, seconds));
    url = data.signedUrl;
    expires = Date.now() + (seconds - 60) * 1000;
  }
  audioCache.set(path, { url, expires });
  return url;
}

globalThis.dictaOnline = {
  api, accountPanel, showAccount: () => auth.show(), prepareMedia, recordState, bannerHTML,
  recordVocabulary, vocabularyStatus: account.vocabularyStatus, rejectedVocabulary: account.rejectedVocabulary,
  usesPagedVocabulary: account.usesPagedVocabulary,
  libraryOwner: () => session?.user.id,
  vocabularyLibrary,
  commitVocabulary,
  openLibraryReviewSnapshot,
  checkVocabularySentence,
  readReviewCards: (ids, signal) => vocabularyRpc('dicta_vocab_review_cards', { p_ids: ids }, { signal }),
  reviewStore,
  canExportVocabulary: () => Boolean(session),
  exportVocabulary,
  isWholeLesson,
  scoreWhole: scoreWholeInBackground,
  mountYouTube,
  showTimingEditor(dialog, lesson, onSaved) {
    showTimingEditor(dialog, { lesson, onSaved, mountYouTube, save: timing =>
      api('/api/lessons/' + encodeURIComponent(lesson.id), { method: 'PATCH', body: JSON.stringify({ timing }) }),
    });
  },
  showLessonForm(dialog, onSaved) {
    if (!session) return auth.show();
    showLessonForm(dialog, { save: createPrivateLesson, onSaved });
  },
  setBaseline: account.setBaseline,
  async loadOnlineSession() {
    const data = await account.loadOnlineSession();
    readsDegraded = data.status === 'degraded';
    storageStatus = data.status;
    void flush();
    return data;
  },
  async importGuestProgress() {
    const saved = await account.importGuestProgress();
    if (saved) location.reload();
    else {
      storageStatus = 'degraded';
      renderStatus();
      retryTimer = setTimeout(flush, 10000);
    }
  },
  declineGuestImport() { account.declineGuestImport(); renderStatus(); },
  async retry() {
    await flush();
    location.reload();
  },
  accountLabel: session ? 'Tài khoản' : 'Đăng nhập',
  storageLabel: session ? 'Online · Đã đăng nhập' : 'Online · Luyện bài mẫu',
};
window.addEventListener('online', flush);
app.classList.add('online-mode');
await import('./app.js');
auth.finishCallback();
