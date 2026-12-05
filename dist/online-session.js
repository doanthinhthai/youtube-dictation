import { applyProgress, createProgressQueue, diffProgress } from './progress-sync.js';
import { applyVocabulary, createVocabularyQueue, vocabularyChanges, visibleVocabulary } from './vocabulary-sync.js';

const guestKey = 'dicta:online:guest';
const importKey = owner => 'dicta:online:guest-import:' + owner;
const stateWithoutWords = ({ words, ...state }) => state;
const reloadVocabularyMessage = 'Kho từ vựng đã được chuyển. Hãy tải bản nháp rồi tải lại trang để tiếp tục.';
async function snapshotDigest(snapshot) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
}

function json(storage, key, fallback = null) {
  try { return JSON.parse(storage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

async function sendAll(changes, send) {
  for (let offset = 0; offset < changes.length; ) {
    const batch = [];
    let size = 0;
    const encoder = new TextEncoder();
    while (offset < changes.length && batch.length < 25) {
      const change = changes[offset];
      const bytes = encoder.encode(JSON.stringify(change)).byteLength;
      if (batch.length && size + bytes > 800000) break;
      batch.push(change); size += bytes; offset++;
    }
    const ids = new Set(await send(batch));
    if (batch.some(change => !ids.has(change.id))) return false;
  }
  return true;
}

export function createOnlineSession({ tabStorage, accountStorage, getAccountId,
  readSamples, readPrivateLessons, readRemoteState, sendChanges, readVocabulary, sendVocabulary,
  vocabularyCache, onVocabularyCacheChange = () => {} }) {
  const slotKey = 'dicta:online:tab';
  const slot = tabStorage.getItem(slotKey) || crypto.randomUUID();
  try { tabStorage.setItem(slotKey, slot); } catch { /* Reading can still work when writes are blocked. */ }
  const queue = createProgressQueue(accountStorage, slot);
  const vocab = createVocabularyQueue(accountStorage, slot);
  const cacheKey = id => 'dicta:online:cache:' + id;
  const wordsKey = id => 'dicta:online:vocab-cache:' + id;
  let ownerId = getAccountId();
  let baseline = {};
  let vocabularyBaseline = [];
  let serverWords = [];
  let mode = 'legacy';
  let pagedVocabulary = false;
  let vocabularyState = 'ready';
  let cacheUnavailable = false;
  let progressSave = '';
  let vocabSave = '';
  let vocabMessage = '';
  let legacyBlocked = false;
  let inFlight = null;

  const legacyGuest = json(accountStorage, guestKey);
  if (legacyGuest && !tabStorage.getItem(guestKey)) {
    try {
      tabStorage.setItem(guestKey, JSON.stringify(legacyGuest));
      accountStorage.removeItem(guestKey);
    } catch { /* Keep the previous copy if transfer failed. */ }
  }

  function storedState(owner) {
    const saved = json(accountStorage, cacheKey(owner));
    return saved?.mode ? saved : saved ? { mode: 'legacy', state: saved } : null;
  }

  function cache(owner, storageMode, state) {
    const saved = storedState(owner);
    const oldWords = saved?.mode === storageMode ? saved.state?.words : undefined;
    const progress = stateWithoutWords(state);
    if (oldWords) progress.words = oldWords;
    try {
      accountStorage.setItem(cacheKey(owner), JSON.stringify({ mode: storageMode, paged: pagedVocabulary, state: progress }));
    } catch { /* Operations have their own durable keys. */ }
  }

  function setCacheUnavailable(owner, value) {
    if (getAccountId() === owner && cacheUnavailable !== value) {
      cacheUnavailable = value;
      onVocabularyCacheChange();
    }
  }

  async function saveWordCache(owner, storageMode, words) {
    if (!vocabularyCache) return;
    try {
      await vocabularyCache.write(owner, storageMode, words);
    } catch {
      setCacheUnavailable(owner, true);
      return;
    }
    setCacheUnavailable(owner, false);
    try {
      if (storageMode === 'rows') accountStorage.removeItem(wordsKey(owner));
      const saved = storedState(owner);
      if (saved?.mode === storageMode && saved.state?.words) {
        accountStorage.setItem(cacheKey(owner), JSON.stringify({ ...saved, state: stateWithoutWords(saved.state) }));
      }
    } catch { /* An older cache can be left in place if storage is unavailable. */ }
  }

  async function readWordCache(owner, storageMode, prior) {
    const old = storageMode === 'rows' ? json(accountStorage, wordsKey(owner)) : prior?.state?.words;
    if (!vocabularyCache) return old;
    try {
      const words = await vocabularyCache.read(owner, storageMode);
      setCacheUnavailable(owner, false);
      if (Array.isArray(words)) return words;
      if (Array.isArray(old)) void saveWordCache(owner, storageMode, old);
    } catch {
      setCacheUnavailable(owner, true);
    }
    return old;
  }
  function hasGuestDraft() {
    const guest = json(tabStorage, guestKey, {});
    return Object.keys(guest.progress ?? {}).length > 0 || Object.keys(guest.days ?? {}).length > 0
      || visibleVocabulary(guest.words ?? []).length > 0;
  }

  const acceptsProgress = change => change.kind !== 'word' || (mode === 'legacy' && !legacyBlocked);
  const pendingImport = owner => json(tabStorage, importKey(owner));
  const ownSession = owner => owner === getAccountId();
  const safeProgress = (batch,owner) => ownSession(owner) ? sendChanges(batch,owner) : [];
  function handleLegacyBlock(error, owner) {
    if (error?.code !== 'DICTA_RELOAD_VOCABULARY' || mode !== 'legacy' || !ownSession(owner)) return false;
    legacyBlocked = true;
    vocabSave = 'failed';
    vocabMessage = reloadVocabularyMessage;
    return true;
  }

  async function flushImport(owner) {
    const importing = pendingImport(owner);
    if (!importing) return true;
    if (mode === 'legacy' && legacyBlocked) return false;
    const progress = importing.progress ?? (importing.changes ?? []).filter(acceptsProgress);
    if (!await sendAll(progress,batch => safeProgress(batch,owner))) return false;
    const wordsSaved = await sendAll(importing.words ?? [], async batch => {
      if (!ownSession(owner)) return [];
      if (mode === 'legacy') return safeProgress(batch.map(op => ({
        id: op.id, at: op.at, kind: 'word', key: [op.cardId], value: { ...op.value, id: op.cardId },
      })),owner);
      if (mode !== 'rows') return [];
      const changes = pagedVocabulary ? batch.map(op => ({ ...op, preserveSchedule: true })) : batch;
      const receipts = await sendVocabulary(changes,owner);
      if (receipts.some(item => !['saved','existing'].includes(item.status))) {
        vocabMessage = 'Một thẻ khách trùng hoặc không hợp lệ. Bản từ vựng khách vẫn được giữ để bạn kiểm tra.';
        vocabSave = 'failed';
      }
      return receipts.filter(item => ['saved','existing'].includes(item.status)).map(item => item.id);
    });
    if (!wordsSaved || !ownSession(owner)) return false;
    const current = tabStorage.getItem(guestKey);
    if (current && (await snapshotDigest(current)) === importing.snapshotDigest
      && current === tabStorage.getItem(guestKey) && ownSession(owner)) tabStorage.removeItem(guestKey);
    if (!ownSession(owner)) return false;
    tabStorage.removeItem(importKey(owner));
    return true;
  }

  function saveLocalState(state) {
    if (!ownSession(ownerId)) throw new Error('Phiên đăng nhập vừa thay đổi. Hãy tải lại trang.');
    try {
      if (ownerId) {
        const saved = mode === 'legacy' ? state : stateWithoutWords(state);
        queue.recordChanges(ownerId, diffProgress(baseline, saved));
        if (mode === 'rows' || (mode === 'legacy' && vocabularyState !== 'error')) cache(ownerId, mode, saved);
        baseline = structuredClone(saved);
        if (queue.pending(ownerId).some(acceptsProgress)) progressSave = 'pending';
      } else {
        tabStorage.setItem(guestKey, JSON.stringify(state));
        progressSave = 'local';
      }
      return true;
    } catch (error) {
      progressSave = 'failed';
      throw error;
    }
  }

  return {
    hasGuestProgress() { return hasGuestDraft() || !!(ownerId && ownSession(ownerId) && pendingImport(ownerId)); },
    shouldOfferGuestImport() {
      return !!ownerId && ownSession(ownerId) && hasGuestDraft() && !pendingImport(ownerId) &&
        !tabStorage.getItem(guestKey + ':declined:' + ownerId);
    },
    declineGuestImport() {
      if (ownerId && ownSession(ownerId)) tabStorage.setItem(guestKey + ':declined:' + ownerId, 'true');
    },
    setBaseline(state) {
      baseline = structuredClone(ownerId && mode !== 'legacy' ? stateWithoutWords(state) : state);
      vocabularyBaseline = state.words ?? [];
    },
    vocabularyStatus: () => vocabularyState,
    vocabularyCacheUnavailable: () => cacheUnavailable,
    saveStatus() {
      if (!ownSession(ownerId)) return '';
      return progressSave === 'failed' || vocabSave === 'failed' ? 'failed' : vocabSave || progressSave;
    },
    vocabularyNotice: () => ownSession(ownerId) ? vocabMessage : '',
    vocabularyMode: () => mode,
    usesPagedVocabulary: () => pagedVocabulary,
    pendingVocabulary: () => ownerId && ownSession(ownerId) && mode === 'rows' ? vocab.pending(ownerId) : [],
    rejectedVocabulary() {
      if (!ownerId || !ownSession(ownerId)) return [];
      const legacy = queue.pending(ownerId).filter(change => !acceptsProgress(change));
      const guest = vocabSave === 'failed' ? pendingImport(ownerId) : null;
      return [...vocab.rejected(ownerId), ...legacy, ...(guest ? guest.words ?? [] : [])];
    },
    hasPending() {
      return !!ownerId && ownSession(ownerId) && (queue.pending(ownerId).some(acceptsProgress) ||
        (!!pendingImport(ownerId) && !(legacyBlocked && mode === 'legacy')) ||
        (mode === 'rows' && vocab.pending(ownerId).length > 0));
    },
    async loadOnlineSession() {
      const owner = getAccountId();
      if (owner !== ownerId) {
        mode = 'legacy';
        pagedVocabulary = false;
        serverWords = [];
        vocabularyBaseline = [];
        vocabularyState = 'ready';
        cacheUnavailable = false;
        progressSave = vocabSave = vocabMessage = '';
        legacyBlocked = false;
      }
      ownerId = owner;
      const samples = readSamples();
      if (!owner) return { status: 'ready', library: await samples, state: json(tabStorage, guestKey, {}) };
      const [lessons, remote] = await Promise.allSettled([readPrivateLessons(owner), readRemoteState(owner)]);
      if (!ownSession(owner)) throw new Error('Phiên đăng nhập vừa thay đổi. Hãy tải lại trang.');
      const cached = storedState(owner);
      const info = remote.status === 'fulfilled' ? remote.value : cached;
      mode = info?.mode ?? 'legacy';
      pagedVocabulary = mode === 'rows' && info?.paged === true;
      const stored = info?.mode ? info.state : info;
      vocabularyState = info ? 'ready' : 'error';
      let words = stored?.words;
      if (pagedVocabulary) {
        words = applyVocabulary([], vocab.pending(owner));
        if (remote.status !== 'fulfilled') vocabularyState = 'cached';
      } else if (mode === 'rows') {
        try {
          if (remote.status !== 'fulfilled') throw remote.reason;
          serverWords = await readVocabulary(owner);
          if (!ownSession(owner)) throw new Error('Phiên đăng nhập vừa thay đổi.');
          void saveWordCache(owner, mode, serverWords);
        } catch {
          if (!ownSession(owner)) throw new Error('Phiên đăng nhập vừa thay đổi.');
          const persisted = await readWordCache(owner, mode, cached);
          serverWords = persisted ?? [];
          vocabularyState = persisted ? 'cached' : 'error';
        }
        words = applyVocabulary(serverWords, vocab.pending(owner));
      } else if (remote.status === 'fulfilled') {
        void saveWordCache(owner, mode, words ?? []);
        if (mode === 'rollback') vocabularyState = 'rollback';
      } else {
        words = await readWordCache(owner, mode, cached);
        vocabularyState = words ? (mode === 'rollback' ? 'rollback' : 'cached') : 'error';
      }
      if (!ownSession(owner)) throw new Error('Phiên đăng nhập vừa thay đổi. Hãy tải lại trang.');
      const data = words ? { ...stored, words } : (stored ?? {});
      const next = applyProgress(data, queue.pending(owner).filter(acceptsProgress), { includeCounters: false });

      if (remote.status === 'fulfilled') cache(owner, mode, next);
      if (this.rejectedVocabulary().length) {
        vocabSave = 'failed';
        vocabMessage = legacyBlocked ? reloadVocabularyMessage : 'Có thay đổi từ vựng chưa đồng bộ. Tải bản nháp để xem lại.';
      }
      return {
        status: lessons.status === 'fulfilled' && remote.status === 'fulfilled' && !['error','cached'].includes(vocabularyState)
          ? 'ready' : 'degraded',
        library: [...await samples, ...(lessons.status === 'fulfilled' ? lessons.value : [])],
        state: next,
      };
    },
    recordState: saveLocalState,
    recordVocabularyOperations(operations) {
      if (!ownerId || !ownSession(ownerId) || !pagedVocabulary) throw new Error('Kho từ vựng mới chưa sẵn sàng.');
      try {
        vocab.record(ownerId, operations);
        vocabSave = 'pending';
      } catch (error) {
        vocabSave = 'failed';
        throw error;
      }
    },
    recordVocabulary(state) {
      if (vocabularyState === 'error') throw new Error('Chưa tải được từ vựng. Hãy thử lại trước khi sửa.');
      if (mode === 'rollback') throw new Error('Sổ tay đang mở ở chế độ chỉ đọc.');
      if (mode === 'legacy' && legacyBlocked) throw new Error(reloadVocabularyMessage);
      try {
        if (!ownSession(ownerId)) throw new Error('Phiên đăng nhập vừa thay đổi. Hãy tải lại trang.');
        if (ownerId && mode === 'rows') {
          const changes = vocab.record(ownerId, vocabularyChanges(vocabularyBaseline, state.words));
          vocabularyBaseline = applyVocabulary(vocabularyBaseline, changes);
          if (changes.length) vocabSave = 'pending';
          return vocabularyBaseline;
        }
        saveLocalState(state);
        if (ownerId) void saveWordCache(ownerId, mode, state.words);
        vocabSave = ownerId ? 'pending' : 'local';
        return state.words;
      } catch (error) {
        vocabSave = 'failed';
        throw error;
      }
    },
    async flushProgress() {
      const owner = ownerId;
      if (!owner || !ownSession(owner)) return false;
      if (inFlight) return inFlight;
      if (!this.hasPending()) return true;
      if (vocabSave === 'pending' || vocab.pending(owner).length || pendingImport(owner)) vocabSave = 'saving';
      if (queue.pending(owner).some(acceptsProgress)) progressSave = 'saving';
      inFlight = (async () => {
        let progressOK = true;
        let vocabOK = true;
        const flushAccepted = () => queue.flushProgress(owner, async changes => {
          const result = await safeProgress(changes,owner);
          return ownSession(owner) ? result : [];
        }, acceptsProgress);
        try {
          progressOK = await flushAccepted();
        } catch (error) {
          progressOK = handleLegacyBlock(error, owner) ? await flushAccepted().catch(() => false) : false;
        }
        if (!ownSession(owner)) return false;
        try {
          if (mode === 'rows') {
            vocabOK = await vocab.flush(owner, async changes => {
              if (!ownSession(owner)) return [];
              const result = await sendVocabulary(changes,owner);
              if (!ownSession(owner)) return [];
              if (result.some(item => item.status === 'conflict')) {
                vocabMessage = 'Thẻ đã được sửa trên thiết bị khác. Bản sửa của bạn vẫn được giữ.';
              } else if (result.some(item => item.status === 'duplicate')) {
                vocabMessage = 'Thẻ đã tồn tại với cùng từ, từ loại và nghĩa. Bản nháp vẫn được giữ.';
              } else if (result.some(item => item.status === 'invalid' || item.status.endsWith('limit'))) {
                vocabMessage = 'Có thẻ vượt giới hạn hoặc không hợp lệ. Bản nháp vẫn được giữ.';
              }
              return result;
            }, saved => {
              serverWords = applyVocabulary(serverWords,saved);
              if (!pagedVocabulary) void saveWordCache(owner, mode, serverWords);
            }, { maxItems: pagedVocabulary ? 200 : 25 });
          }
          const imported = await flushImport(owner);
          vocabOK = vocabOK && imported;
        } catch (error) {
          handleLegacyBlock(error, owner);
          vocabOK = false;
        }
        if (!ownSession(owner)) return false;
        if (progressSave === 'saving') progressSave = progressOK && !queue.pending(owner).some(acceptsProgress) ? 'synced' : 'pending';
        if (vocabSave === 'saving') {
          if (!vocabOK && vocab.rejected(owner).length) vocabSave = 'failed';
          else if (vocabOK && progressOK && !this.hasPending()) vocabSave = 'synced';
          else vocabSave = 'pending';
        }
        return progressOK && vocabOK;
      })();
      try { return await inFlight; }
      finally { inFlight = null; }
    },
    async importGuestProgress() {
      if (inFlight) await inFlight;
      if (!ownerId || !ownSession(ownerId) || !this.hasGuestProgress()) return false;
      try {
        if (!pendingImport(ownerId)) {
          const snapshot = tabStorage.getItem(guestKey);
          const { progress, days, words } = JSON.parse(snapshot);
          const importing = {
            snapshotDigest: await snapshotDigest(snapshot), progress: diffProgress({}, { progress, days }),
            words: visibleVocabulary(words ?? []).map(word => ({
              id: crypto.randomUUID(), at: Date.now(), kind: 'import', cardId: word.id, value: word,
            })),
          };
          if (!ownSession(ownerId)) return false;
          tabStorage.setItem(importKey(ownerId), JSON.stringify(importing));
        }
        return this.flushProgress();
      } catch {
        vocabSave = 'failed';
        return false;
      }
    },
  };
}
