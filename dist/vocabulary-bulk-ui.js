import { dayKey } from './core.js';
import { wordKey } from './vocabulary.js';
import { visibleVocabulary } from './vocabulary-sync.js';
import {
  advanceVocabularyImportJob, createVocabularyImportJob, loadVocabularyStarter, nextVocabularyImportBatch,
  parseVocabularyImport, previewVocabularyImport, splitVocabularyBackup, vocabularyImportLimit,
} from './vocabulary-io.js';

const guestCardLimit = 150;
const guestByteLimit = 1024 * 1024;
const detailLimit = 25;

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function field(label, control) {
  return element('label', { class: 'vlib-field' }, element('span', {}, label), control);
}

function button(label, primary = false) {
  return element('button', { type: 'button', class: primary ? 'vlib-button vlib-primary' : 'vlib-button' }, label);
}

const deckNameKey = wordKey;

function prepareDecks(decks, destination, newName, incoming) {
  const operations = [];
  const system = decks.find(deck => deck.kind === 'system');
  const byName = new Map(decks.filter(deck => deck.kind === 'user').map(deck => [deckNameKey(deck.name), deck.id]));
  let sortOrder = Math.max(-1, ...decks.map(deck => deck.sortOrder ?? 0)) + 1;

  function makeDeck(name, importedOrder) {
    const key = deckNameKey(name);
    if (byName.has(key)) return byName.get(key);
    if (key === 'chưa phân loại') return system?.id;
    const deckId = crypto.randomUUID();
    const order = importedOrder ?? sortOrder;
    sortOrder = Math.max(order, sortOrder) + 1;
    operations.push({ id: crypto.randomUUID(), kind: 'deck-create', deckId, value: { name, sortOrder: order } });
    byName.set(key, deckId);
    return deckId;
  }

  const target = destination === 'new' ? makeDeck(newName) : destination;
  const hasUserDecks = byName.size > Number(destination === 'new');
  const imported = new Map(incoming.map(deck => [deck.id, deck.kind === 'system'
    ? system?.id : makeDeck(deck.name, hasUserDecks ? undefined : deck.sortOrder)]));
  return { operations, targetDeckIds: target ? [target] : [], resolveDeckId: deck => imported.get(deck.id) };
}

async function readMatches(rows, findDuplicates, alive) {
  const matches = [];
  let offline = false;
  for (let i = 0; i < rows.length && alive(); i += 200) {
    const part = rows.slice(i, i + 200).map(({ value: { word, note, kind, partOfSpeech } }) => ({
      word, note, kind, partOfSpeech,
    }));
    const batch = await findDuplicates(part);
    matches.push(...batch);
    offline ||= Boolean(batch.offline);
  }
  return { matches, offline };
}

function summarizeImport(job) {
  const statuses = new Map();
  let created = 0, decks = 0;
  for (const [index, receipt] of job.receipts.entries()) {
    if (receipt.status === 'saved') {
      if (job.operations[index].kind === 'deck-create') decks++;
      else created++;
    } else statuses.set(receipt.status, (statuses.get(receipt.status) ?? 0) + 1);
  }
  const existing = statuses.get('existing') ?? 0;
  const limit = statuses.get('limit') ?? 0;
  const deckLimit = statuses.get('deck_limit') ?? 0;
  const failed = job.receipts.length - created - decks - existing - limit - deckLimit;
  const summary = [`${created} thẻ mới, ${existing} thẻ đã có, ${decks} bộ mới.`];
  if (limit) summary.push(`${limit} thẻ vượt giới hạn 20.000 thẻ của tài khoản.`);
  if (deckLimit) summary.push(`${deckLimit} bộ vượt giới hạn số bộ của tài khoản.`);
  if (failed) summary.push(`${failed} thao tác chưa áp dụng được. Hãy kiểm tra bộ đích rồi xem trước lại.`);
  return summary.join(' ');
}

export function showVocabularyBulk({
  owner, currentOwner, services, commit, deckId, starter, guestWords, saveGuest, signIn, onSaved,
}) {
  const previousFocus = document.activeElement;
  const titleId = 'vocabulary-bulk-title';
  const dialog = element('dialog', { class: 'vlib-dialog', 'aria-labelledby': titleId });
  const title = element('h2', { id: titleId }, starter ? 'Thêm bộ mẫu vào thư viện' : 'Nhập từ vựng');
  const form = element('div', { class: 'vlib-form' });
  const file = element('input', { type: 'file', accept: '.csv,.txt,.json,text/csv,text/plain,application/json' });
  const paste = element('textarea', { rows: 5, spellcheck: 'false' });
  const template = element('select', { 'aria-label': 'Bộ mẫu' });
  const part = element('select', {});
  const partField = field('Phần của bản sao JSON', part);
  partField.hidden = true;
  const destination = element('select', {}, element('option', { value: '' }, 'Theo file hoặc Chưa phân loại'));
  const newName = element('input', { maxlength: 60 });
  const newNameField = field('Tên bộ mới', newName);
  newNameField.hidden = true;
  const spread = element('input', { type: 'number', min: 0, max: vocabularyImportLimit, step: 1, value: 20 });
  const fill = element('input', { type: 'checkbox' });
  const preserve = element('input', { type: 'checkbox' });
  const issue = element('p', { class: 'vlib-error', role: 'alert' });
  const status = element('p', { class: 'vlib-status', role: 'status' });
  const progress = element('progress', { max: 1, value: 0, 'aria-label': 'Tiến độ nhập từ vựng' });
  progress.hidden = true;
  const preview = element('section', { 'aria-label': 'Xem trước dữ liệu nhập' });
  const source = element('fieldset', { class: 'vlib-form-fields' }, element('legend', { class: 'vlib-sr-only' }, 'Nguồn nhập'));
  const settings = element('fieldset', { class: 'vlib-form-fields' }, element('legend', { class: 'vlib-sr-only' }, 'Tùy chọn nhập'));
  const read = button('Xem trước');
  const apply = button(starter ? 'Thêm bộ mẫu' : 'Nhập thẻ', true);
  const resume = button('Tiếp tục lô đã lưu', true);
  const close = button('Đóng');
  const login = button('Đăng nhập');
  const actions = element('div', { class: 'vlib-actions vlib-dialog-actions' }, login, close, read, apply, resume);
  let deckList = [], checked, job, templates, chunks, busy = false;
  let checkingJob = Boolean(owner);

  const alive = () => dialog.open && currentOwner() === owner;
  function updateControls() {
    source.disabled = settings.disabled = busy || checkingJob || Boolean(job);
    read.hidden = apply.hidden = Boolean(job);
    read.disabled = busy || checkingJob;
    apply.disabled = busy || !(checked?.rows.length || (owner && checked?.decks.length));
    resume.hidden = !job;
    resume.disabled = busy;
  }

  function problem(error) {
    if (dialog.open) {
      status.textContent = '';
      issue.textContent = error.message || 'Chưa xử lý được dữ liệu nhập.';
    }
  }

  async function run(action) {
    if (busy || !alive()) return;
    busy = true;
    issue.textContent = '';
    updateControls();
    try { await action(); }
    catch (error) { problem(error); }
    finally { busy = false; updateControls(); }
  }

  function renderLines(label, rows, content) {
    if (!rows.length) return;
    const list = element('ol');
    for (const row of rows.slice(0, detailLimit)) list.append(element('li', {}, content(row)));
    const detail = element('details', {},
      element('summary', {}, `${label} (${rows.length})`), list);
    if (rows.length > detailLimit) detail.append(element('p', {}, `Đang hiển thị ${detailLimit} mục đầu.`));
    preview.append(detail);
  }

  function renderPreview(result, offline) {
    preview.replaceChildren(element('p', {},
      `${result.validCount} dòng hợp lệ · ${result.errors.length} lỗi · ${result.newCount} thẻ mới · ${result.duplicateCount} dòng trùng · ${result.sameHeadwordCount} cùng từ khác nghĩa hoặc từ loại`));
    renderLines('Dòng lỗi', result.errors, row => `Dòng ${row.line} · ${row.message}`);
    renderLines('Thẻ trùng', result.rows.filter(row => row.status === 'duplicate'),
      row => `Dòng ${row.line} · ${row.value.word} · ${row.value.note ?? ''}`);
    renderLines('Cùng từ khác nghĩa hoặc từ loại', result.rows.filter(row => row.status === 'same-headword'),
      row => `Dòng ${row.line} · ${row.value.word} · ${row.value.note ?? ''}`);
    if (offline) preview.append(element('p', {}, 'Đang kiểm tra trùng theo dữ liệu đã lưu trên thiết bị. Máy chủ sẽ kiểm tra lại khi đồng bộ.'));
    status.textContent = result.rows.length ? 'Bản xem trước đã sẵn sàng.' : 'Chưa có thẻ hợp lệ để nhập.';
  }

  async function checkSource() {
    checked = null;
    preview.replaceChildren();
    status.textContent = 'Đang kiểm tra dữ liệu nhập…';
    let parsed;
    if (starter) {
      if (!templates) throw new Error('Bộ mẫu chưa tải xong.');
      const id = template.value;
      parsed = id ? { ...templates, decks: templates.decks.filter(deck => deck.id === id),
        rows: templates.rows.filter(row => row.decks.some(deck => deck.id === id)) } : templates;
    } else {
      if (chunks === undefined) {
        const input = file.files[0] ? await file.files[0].text() : paste.value;
        if (!input.trim()) throw new Error('Hãy chọn file hoặc dán nội dung từ vựng.');
        const parts = owner && splitVocabularyBackup(input);
        if (parts) {
          chunks = parts;
          part.replaceChildren(...chunks.map((_, index) =>
            element('option', { value: index }, `Phần ${index + 1}/${chunks.length}`)));
          partField.hidden = false;
        } else parsed = parseVocabularyImport(input);
      }
      if (chunks) parsed = parseVocabularyImport(chunks[Number(part.value)]);
    }
    const { matches, offline } = owner && alive()
      ? await readMatches(parsed.rows, services.findDuplicates, alive) : { matches: [], offline: false };
    if (!alive()) return;
    checked = previewVocabularyImport(parsed, owner ? [] : guestWords(), matches);
    renderPreview(checked, offline);
  }

  function importGuest() {
    const current = guestWords();
    const existingCount = visibleVocabulary(current).length;
    if (existingCount + checked.newCount > guestCardLimit) {
      throw new Error(`Sổ tay khách chứa tối đa ${guestCardLimit} thẻ. Hãy đăng nhập để nhập bộ lớn hơn.`);
    }
    const plan = createVocabularyImportJob(checked, { spread: 0 });
    const skipped = new Set(checked.occupiedCardIds);
    const words = plan.operations.filter(op => !skipped.has(op.cardId)).map(op => {
      const deck = checked.decks.find(item => op.deckIds.includes(item.id));
      return { ...op.value, id: op.cardId, due: dayKey(), ...(deck && { topic: deck.name }) };
    });
    const next = [...current, ...words];
    if (new TextEncoder().encode(JSON.stringify(next)).byteLength > guestByteLimit) {
      throw new Error('Sổ tay khách đã gần đầy. Hãy đăng nhập để nhập thêm.');
    }
    if (!saveGuest(next)) throw new Error('Chưa lưu được bộ từ trong phiên trình duyệt này.');
    status.textContent = `Đã nhập ${words.length} thẻ. Đăng nhập để đồng bộ thẻ sang thiết bị khác.`;
    checked = null;
    onSaved();
  }

  async function applyJob() {
    while (alive() && job.offset < job.operations.length) {
      const receipts = await commit(nextVocabularyImportBatch(job));
      if (currentOwner() !== owner) return;
      if (receipts.some(receipt => receipt.status === 'queued')) {
        status.textContent = 'Đã lưu lô đang chờ. Bạn có thể tiếp tục nhập khi kết nối ổn định.';
        onSaved();
        return;
      }
      const advanced = advanceVocabularyImportJob(job, receipts);
      if (!await services.changeJob(owner, job, advanced)) {
        throw new Error('Lô nhập vừa thay đổi ở tab khác. Hãy mở lại cửa sổ nhập.');
      }
      job = advanced;
      progress.value = job.offset;
      status.textContent = `Đã xử lý ${job.offset}/${job.operations.length} thao tác.`;
    }
    if (!alive()) return;
    status.textContent = summarizeImport(job);
    if (!await services.changeJob(owner, job)) throw new Error('Lô nhập vừa thay đổi ở tab khác. Hãy mở lại cửa sổ nhập.');
    job = checked = null;
    if (chunks && part.selectedIndex + 1 < chunks.length) {
      part.selectedIndex++;
      status.textContent += ' Hãy xem trước phần tiếp theo để nhập tiếp.';
    }
    onSaved();
  }

  async function importAccount() {
    const typedName = newName.value.trim();
    if (destination.value === 'new' && (!typedName || [...typedName].length > 60)) {
      throw new Error('Tên bộ cần từ 1 đến 60 ký tự.');
    }
    if (destination.value === 'new' && deckList.some(deck => deckNameKey(deck.name) === deckNameKey(typedName))) {
      throw new Error('Tên bộ đã có. Hãy chọn bộ đó trong danh sách.');
    }
    const definitions = prepareDecks(deckList, destination.value, typedName, checked.decks);
    const planned = createVocabularyImportJob(checked, {
      ...definitions, spread: spread.valueAsNumber, preserveSchedule: preserve.checked, fillMissing: fill.checked,
    });
    planned.id = crypto.randomUUID();
    planned.operations = [...definitions.operations, ...planned.operations];
    if (!planned.operations.length) {
      status.textContent = 'Các bộ đã có trong thư viện.';
      return;
    }
    let started;
    try { started = await services.changeJob(owner, null, planned); }
    catch { throw new Error('Chưa lưu được lô nhập trên thiết bị. Hãy mở quyền lưu trữ rồi thử lại.'); }
    if (!started) throw new Error('Tài khoản đã có lô nhập ở tab khác. Hãy mở lại để tiếp tục lô đó.');
    job = planned;
    if (!alive()) return;
    progress.max = job.operations.length;
    progress.value = 0;
    progress.hidden = false;
    await applyJob();
  }

  if (starter) source.append(field('Bộ mẫu', template));
  else source.append(field('Chọn file CSV, TXT hoặc JSON', file), field('Hoặc dán nội dung', paste), partField);
  if (owner) {
    settings.append(field('Bộ đích cho tất cả thẻ', destination), newNameField,
      element('label', { class: 'vlib-check' }, fill, ' Chỉ bổ sung trường còn trống của thẻ trùng'),
      element('label', { class: 'vlib-check' }, preserve, ' Giữ level và ngày ôn có sẵn trong JSON'),
      field('Số thẻ mới tối đa mỗi ngày ôn (0 để tắt)', spread));
    login.hidden = true;
  } else {
    form.append(element('p', {}, `Khách có thể lưu tối đa ${guestCardLimit} thẻ trong tab này. Đăng nhập để tạo bộ và đồng bộ.`));
  }
  form.append(source, settings, issue, status, preview, progress, actions);
  dialog.append(element('header', { class: 'vlib-dialog-head' }, title), form);
  document.body.append(dialog);

  for (const control of [file, paste, template, part]) control.addEventListener('input', () => {
    if (control === file || control === paste) {
      chunks = undefined;
      partField.hidden = true;
    }
    checked = null;
    preview.replaceChildren();
    status.textContent = '';
    updateControls();
  });
  paste.addEventListener('input', () => { file.value = ''; });
  destination.addEventListener('change', () => {
    newNameField.hidden = destination.value !== 'new';
    if (!newNameField.hidden) newName.focus();
  });
  read.addEventListener('click', () => run(checkSource));
  apply.addEventListener('click', () => run(owner ? importAccount : importGuest));
  resume.addEventListener('click', () => run(applyJob));
  close.addEventListener('click', () => dialog.close());
  login.addEventListener('click', () => { dialog.close(); signIn(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (previousFocus?.isConnected && !document.querySelector('dialog[open]')) previousFocus.focus();
  });

  dialog.showModal();
  updateControls();
  void run(async () => {
    if (owner) {
      try {
        job = await services.readJob();
      } catch {
        throw new Error('Chưa mở được bộ nhớ nhập từ vựng trên thiết bị. Hãy kiểm tra quyền lưu trữ.');
      } finally { checkingJob = false; }
      if (!alive()) return;
      if (job) {
        progress.max = job.operations.length;
        progress.value = job.offset;
        progress.hidden = false;
        status.textContent = `Có lô nhập đã lưu. Đã xử lý ${job.offset}/${job.operations.length} thao tác.`;
        return;
      }
      ({ decks: deckList } = await services.readContext());
      for (const deck of deckList) destination.append(element('option', { value: deck.id }, deck.name));
      destination.append(element('option', { value: 'new' }, 'Tạo bộ mới'));
      if (deckList.some(deck => deck.id === deckId)) destination.value = deckId;
    }
    if (starter) {
      templates = await loadVocabularyStarter();
      template.append(element('option', { value: '' }, 'Tất cả bộ mẫu'));
      for (const deck of templates.decks) template.append(element('option', { value: deck.id }, deck.name));
      await checkSource();
    }
  });
  return dialog;
}
