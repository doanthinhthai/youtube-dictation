import { dayKey, tokens } from './core.js';
import { familyParts, normalizeFamilyPart, parseWordDetails, prepositionPhrase, wordDetails, wordKey, wordLevel, wordType, wordTypes } from './vocabulary.js';
import { cardDeckIds, cardDetailEditorData, libraryCardEditFields } from './vocabulary-card-edit.js';

const batchSize = 100;
const accepted = new Set(['saved', 'applied', 'existing', 'noop', 'queued']);
const prepositions = new Set('about above across after against along among around as at before behind below beneath beside between beyond by concerning despite during except for from in inside into like near of off on onto opposite outside over past per regarding since through throughout till to toward towards under underneath until upon via with within without'.split(' '));
const failureMessages = {
  conflict: 'Dữ liệu vừa thay đổi. Tải lại thư viện rồi thử lại.',
  duplicate: 'Đã có mục trùng trong thư viện.',
  limit: 'Thư viện đã đạt giới hạn 20.000 thẻ.',
  deck_limit: 'Thư viện đã đạt giới hạn số bộ.',
  invalid: 'Dữ liệu chưa hợp lệ. Kiểm tra lại thông tin đã nhập.',
};

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value == null || value === false) continue;
    if (name === 'class') node.className = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.filter(child => child != null));
  return node;
}

function button(label, action, variant = '', attributes = {}) {
  const control = element('button', { type: 'button', class: `vlib-button ${variant}`, ...attributes }, label);
  control.addEventListener('click', action);
  return control;
}

function select(entries, selected) {
  const control = element('select');
  setOptions(control, entries, selected);
  return control;
}

function setOptions(control, entries, selected) {
  control.replaceChildren(...entries.map(([value, label]) => element('option', { value }, label)));
  if (selected != null) control.value = selected;
}

function field(label, control) {
  return element('label', { class: 'vlib-field' }, element('span', {}, label), control);
}

function input(value = '', maxLength, options = {}) {
  const control = element('input', { type: 'text', maxlength: maxLength, ...options });
  control.value = value ?? '';
  return control;
}

function textarea(value, maxLength, rows) {
  const control = element('textarea', { maxlength: maxLength, rows });
  control.value = value ?? '';
  return control;
}

function check(label, checked) {
  const control = element('input', { type: 'checkbox' });
  control.checked = checked;
  return { control, label: element('label', { class: 'vlib-check' }, control, element('span', {}, label)) };
}

function dialog(host, title, content, { returnFocus } = {}) {
  const opener = document.activeElement;
  const label = `vlib-${crypto.randomUUID()}`;
  const heading = element('h2', { id: label }, title);
  const modal = element('dialog', { class: 'vlib-dialog', 'aria-labelledby': label },
    element('header', { class: 'vlib-dialog-head' }, heading), content);
  modal.addEventListener('close', () => {
    modal.remove();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    else returnFocus?.();
  }, { once: true });
  host.append(modal);
  modal.showModal();
  return modal;
}

function createForm(host, title, label, { danger, returnFocus } = {}) {
  const controls = element('fieldset', { class: 'vlib-form-fields' });
  const problem = element('div', { class: 'vlib-error', role: 'alert' });
  const status = element('p', { class: 'vlib-status', role: 'status' });
  const submit = element('button', { class: `vlib-button ${danger ? 'vlib-danger' : 'vlib-primary'}`, type: 'submit' }, label);
  const cancel = button('Hủy', () => modal.close());
  const form = element('form', { class: 'vlib-form' }, controls, problem, status,
    element('footer', { class: 'vlib-actions vlib-dialog-actions' }, cancel, submit));
  const modal = dialog(host, title, form, { returnFocus });
  modal.addEventListener('cancel', event => {
    if (controls.disabled) event.preventDefault();
  });
  function pending(busy) {
    controls.disabled = busy;
    cancel.disabled = busy;
    submit.disabled = busy;
  }
  return { controls, problem, status, submit, form, modal, pending };
}

function operation(kind, fields) {
  return { id: crypto.randomUUID(), kind, ...fields };
}

function receiptStatus(receipt) {
  return typeof receipt === 'string' ? receipt : receipt?.status;
}

function receiptError(receipt) {
  return failureMessages[receiptStatus(receipt)] ?? 'Không nhận được xác nhận lưu. Thử lại.';
}

function errorText(error) {
  return error?.message || 'Không thể kết nối với thư viện. Thử lại.';
}

function isSystem(deck) {
  return deck?.kind === 'system';
}

function levelBar(levels = []) {
  const counts = Array.from({ length: 5 }, (_, index) => Math.max(0, Number(levels[index]) || 0));
  const text = counts.map((count, index) => `Level ${index + 1}: ${count}`).join(', ');
  const bar = element('span', { class: 'vlib-level-bar', role: 'img', 'aria-label': text, title: text });
  counts.forEach((count, index) => {
    if (!count) return;
    const segment = element('span', { class: `vlib-level-${index + 1}` });
    segment.style.flexGrow = count;
    bar.append(segment);
  });
  return bar;
}

function prepositionChoices(phrase) {
  return [...phrase.matchAll(/[a-z]+/gi)].flatMap(match => {
    const answer = match[0].toLowerCase();
    return prepositions.has(answer) ? [{
      index: String(match.index),
      answer,
      prompt: `${phrase.slice(0, match.index)}___${phrase.slice(match.index + match[0].length)}`,
    }] : [];
  });
}

function familyRow(entry, remove) {
  const options = [['', 'Chọn từ loại'], ...Object.entries(familyParts).map(([part, short]) => [part, `${part} (${short})`])];
  const partValue = normalizeFamilyPart(entry.part);
  if (partValue && !Object.hasOwn(familyParts, partValue)) options.push([partValue, partValue]);
  const part = select(options, partValue);
  const word = input(entry.word, 80);
  const note = input(entry.note, 300);
  const row = element('div', { class: 'vlib-family-row' },
    field('Từ loại', part), field('Từ', word), field('Nghĩa', note),
    button('Xóa dòng', () => remove(row), '', { 'aria-label': 'Xóa dòng họ từ' }));
  return { row, focus: part, read: () => {
    if (entry.word && word.value === entry.word && note.value === entry.note && part.value === partValue) return entry;
    return parseWordDetails([{ part: part.value, word: word.value, note: note.value }], []).family[0];
  } };
}

function prepositionRow(entry, remove, headword) {
  const originalPhrase = entry.prompt ? prepositionPhrase(entry) : '';
  const phrase = input(originalPhrase, 300);
  const meaning = input(entry.meaning, 300);
  const prompt = input(entry.prompt, 500, { placeholder: 'apply ___ a job' });
  const answer = input(entry.answer, 80, { placeholder: 'for' });
  const candidates = select([]);
  const preview = element('fieldset', { class: 'vlib-preposition-preview' },
    element('legend', {}, 'Xem trước bài ôn'), field('Giới từ cần điền', candidates),
    field('Câu hỏi có chỗ trống ___', prompt), field('Đáp án', answer));
  const row = element('div', { class: 'vlib-preposition-row' },
    field('Cụm giới từ', phrase), field('Nghĩa', meaning), preview,
    button('Xóa dòng', () => remove(row), '', { 'aria-label': 'Xóa dòng giới từ' }));
  let choices = [];
  let automatic = !entry.prompt;
  function setPreview(choice) {
    prompt.value = choice?.prompt ?? '';
    answer.value = choice?.answer ?? '';
  }
  function updateChoices(fromPhrase) {
    const text = phrase.value.trim();
    choices = prepositionChoices(text);
    if (fromPhrase && automatic) {
      let suggestion;
      if (choices.length) {
        try {
          [suggestion] = parseWordDetails([], [{ phrase: text, meaning: answer.placeholder }], { headword: headword() }).prepositions;
        } catch { /* An unmatched phrase can use a manually entered preview. */ }
      }
      setPreview(suggestion ?? choices[0]);
    }
    const picked = choices.find(choice => choice.prompt === prompt.value && choice.answer === answer.value);
    setOptions(candidates, [['', 'Tự sửa câu hỏi và đáp án'], ...choices.map(choice => [choice.index, choice.prompt])], picked?.index ?? '');
  }
  phrase.addEventListener('input', () => updateChoices(true));
  candidates.addEventListener('change', () => {
    automatic = Boolean(candidates.value);
    if (automatic) setPreview(choices.find(choice => choice.index === candidates.value));
    else prompt.focus();
  });
  for (const control of [prompt, answer]) control.addEventListener('input', () => {
    automatic = false;
    updateChoices(false);
  });
  updateChoices(false);
  const values = () => ({ phrase: phrase.value.trim(), meaning: meaning.value.trim(), prompt: prompt.value.trim(), answer: answer.value.trim() });
  const initial = values();
  function read() {
    const details = values();
    if (entry.prompt && Object.keys(initial).every(key => initial[key] === details[key])) return entry;
    if (Object.values(details).every(value => !value)) return null;
    if (!details.prompt.includes('___') || !tokens(details.answer).length) {
      throw new Error('Mỗi mẫu giới từ cần có chỗ trống ___ trong câu hỏi và đáp án để chấm.');
    }
    if (entry.prompt && !entry.phrase && !entry.meaning && !details.meaning && details.phrase === initial.phrase) {
      return { ...entry, prompt: details.prompt, answer: details.answer };
    }
    if (!details.phrase || !details.meaning) throw new Error('Điền cả cụm giới từ và nghĩa ở mỗi dòng đã dùng.');
    return details;
  }
  return { row, focus: phrase, read };
}

function detailRows(title, { rows: entries, suggestions = [] }, addLabel, makeRow, describeSuggestion) {
  const list = element('div', { class: 'vlib-detail-list' });
  const rows = new Map();
  const add = button(addLabel, () => append({}, true));
  const group = element('fieldset', { class: 'vlib-detail-group' }, element('legend', {}, title), list, add);
  let touched = false;
  let useSuggestions;
  const touch = () => { touched = true; };
  list.addEventListener('input', touch);
  list.addEventListener('change', touch);
  function updateButtons() {
    add.disabled = rows.size >= 8;
    if (useSuggestions) useSuggestions.disabled = rows.size + suggestions.length > 8;
  }
  function append(entry, focus = false) {
    const details = makeRow(entry, row => {
      touch();
      const order = [...rows.keys()];
      const index = order.indexOf(row);
      rows.delete(row);
      row.remove();
      updateButtons();
      const next = rows.get(order[index + 1]) ?? rows.get(order[index - 1]);
      (next?.focus ?? add).focus();
    });
    rows.set(details.row, details);
    list.append(details.row);
    updateButtons();
    if (focus) details.focus.focus();
  }
  entries.forEach(entry => append(entry));
  if (suggestions.length) {
    useSuggestions = button('Dùng gợi ý', () => {
      touch();
      suggestions.forEach((entry, index) => append(entry, index === 0));
      preview.hidden = true;
    });
    const preview = element('div', { class: 'vlib-detail-suggestions' }, element('p', {}, 'Gợi ý từ bộ mẫu'),
      element('ul', {}, ...suggestions.map(describeSuggestion)), useSuggestions);
    group.append(preview);
    updateButtons();
  }
  return { group, get touched() { return touched; }, read: () => [...rows.values()].map(row => row.read()).filter(Boolean) };
}

export async function openLibraryCardEditor(host, {
  card, defaults = {}, readContext, findDuplicates, readCard, commit, onSaved, onOpenDuplicate, returnFocus,
}) {
  const editor = createForm(host, card ? 'Sửa thẻ' : 'Thêm thẻ', 'Lưu thẻ', { returnFocus });
  const { controls, problem, status, form, modal, pending } = editor;
  pending(true);
  status.textContent = 'Đang tải các bộ từ…';
  let context;
  try {
    context = await readContext();
  } catch (error) {
    pending(false);
    editor.submit.disabled = true;
    status.textContent = '';
    problem.textContent = errorText(error);
    return modal;
  }
  if (!host.isConnected || !modal.open) return modal;
  const entry = card ?? defaults;
  const word = input(entry.word, 80, { required: true, lang: 'en' });
  const partEntries = [['', 'Chưa chọn'], ...Object.entries(familyParts).map(([part, short]) => [part, `${part} (${short})`])];
  const partValue = normalizeFamilyPart(entry.partOfSpeech);
  if (partValue && !Object.hasOwn(familyParts, partValue)) partEntries.push([partValue, partValue]);
  const part = select(partEntries, partValue);
  const kind = select(Object.entries(wordTypes), wordType(entry));
  const note = textarea(entry.note, 300, 2);
  const example = textarea(entry.context, 500, 2);
  example.lang = 'en';
  const initialDecks = cardDeckIds(entry);
  const deckInputs = new Map();
  const pickDecks = element('fieldset', { class: 'vlib-detail-group' }, element('legend', {}, 'Bộ từ'),
    element('p', { class: 'vlib-status' }, 'Để trống để lưu vào Chưa phân loại.'));
  const deckList = element('div', { class: 'vlib-deck-options' });
  for (const deck of context.decks) {
    const option = check(deck.name, initialDecks.includes(deck.id));
    deckInputs.set(deck.id, option.control);
    deckList.append(option.label);
  }
  pickDecks.append(deckList);
  const details = cardDetailEditorData(entry);
  if (!card) {
    const defaultsWithDetails = wordDetails(entry);
    details.family = { rows: defaultsWithDetails.family };
    details.prepositions = { rows: defaultsWithDetails.prepositions };
  }
  const families = detailRows('Họ từ', details.family, '+ Thêm dòng họ từ', familyRow,
    item => element('li', {}, element('strong', { lang: 'en' }, item.word), ` (${item.part}) · ${item.note}`));
  const patterns = detailRows('Giới từ', details.prepositions, '+ Thêm dòng giới từ',
    (row, remove) => prepositionRow(row, remove, () => word.value),
    item => element('li', {}, element('strong', { lang: 'en' }, prepositionPhrase(item)), ` · ${item.meaning}`));
  const saveAnyway = check('Lưu với nghĩa hoặc từ loại khác', false);
  saveAnyway.label.hidden = true;
  controls.append(field('Từ hoặc cụm từ', word), element('div', { class: 'vlib-form-pair' }, field('Từ loại', part), field('Loại thẻ', kind)),
    field('Nghĩa', note), field('Ví dụ', example), pickDecks, families.group, patterns.group, saveAnyway.label);
  status.textContent = '';
  pending(false);
  word.focus();

  const readBasicFields = () => ({
    word: word.value.trim(), note: note.value.trim(), context: example.value.trim(),
    kind: kind.value, partOfSpeech: part.value,
  });
  const baseline = { ...entry, ...readBasicFields() };

  let lastRequest;
  let acknowledged = '';
  form.addEventListener('input', event => {
    if ([word, part, kind, note].includes(event.target)) {
      acknowledged = '';
      problem.replaceChildren();
      saveAnyway.control.checked = false;
      saveAnyway.label.hidden = true;
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (controls.disabled) return;
    problem.replaceChildren();
    status.textContent = '';
    pending(true);
    let completed;
    function showDuplicate(duplicateId) {
      problem.replaceChildren('Đã có thẻ cùng từ, từ loại và nghĩa. ', button('Mở thẻ có sẵn', async event => {
        const link = event.currentTarget;
        link.disabled = true;
        try {
          if (onOpenDuplicate) {
            modal.close();
            await onOpenDuplicate(duplicateId);
          } else if (readCard) {
            const existing = await readCard(duplicateId);
            if (!existing) throw new Error('Thẻ này không còn trong thư viện.');
            modal.close();
            await openLibraryCardEditor(host, { card: existing, readContext, readCard, findDuplicates, commit, onSaved, returnFocus });
          }
        } catch (error) {
          problem.append(element('p', {}, errorText(error)));
          link.disabled = false;
        }
      }));
    }
    try {
      const draft = readBasicFields();
      if (!wordKey(draft.word)) throw new Error('Nhập từ hoặc cụm từ.');
      if (!card || families.touched) draft.family = families.read();
      if (!card || patterns.touched) draft.prepositions = patterns.read();
      const deckIds = [...deckInputs].filter(([, control]) => control.checked).map(([id]) => id);
      let edit;
      if (card) {
        deckIds.push(...initialDecks.filter(id => !deckInputs.has(id)));
        edit = libraryCardEditFields(card, baseline, draft, deckIds);
        if (!edit) {
          modal.close();
          return;
        }
      } else {
        for (const key of ['source', 'lessonId', 'topic']) if (Object.hasOwn(entry, key)) draft[key] = entry[key];
        draft.due = entry.due ?? dayKey();
        edit = { deckIds, value: draft };
      }
      const { word: headword, partOfSpeech, kind: wordKind, note: meaning } = card ? { ...card, ...edit.value } : draft;
      const duplicateDraft = { word: headword, partOfSpeech, kind: wordKind, note: meaning, id: card?.id };
      const identity = JSON.stringify([headword, partOfSpeech, wordKind, meaning]);
      const request = JSON.stringify(edit);
      if (request !== lastRequest?.key) {
        status.textContent = 'Đang kiểm tra thẻ trùng…';
        const [duplicate] = await findDuplicates([duplicateDraft]);
        if (duplicate?.duplicateId && duplicate.duplicateId !== card?.id) {
          showDuplicate(duplicate.duplicateId);
          return;
        }
        const similar = duplicate?.similarId && duplicate.similarId !== card?.id;
        if (similar && (acknowledged !== identity || !saveAnyway.control.checked)) {
          if (acknowledged !== identity) saveAnyway.control.checked = false;
          acknowledged = identity;
          problem.textContent = 'Đã có thẻ cùng cách viết với nghĩa hoặc từ loại khác.';
          saveAnyway.label.hidden = false;
          return;
        }
        lastRequest = { key: request, op: operation(card ? 'content-patch' : 'create',
          card ? edit : { ...edit, cardId: crypto.randomUUID() }) };
      }
      status.textContent = 'Đang lưu thẻ…';
      const [saved] = await commit([lastRequest.op]);
      if (!accepted.has(receiptStatus(saved))) {
        if (receiptStatus(saved) === 'duplicate') {
          const [duplicate] = await findDuplicates([duplicateDraft]);
          if (duplicate?.duplicateId && duplicate.duplicateId !== card?.id) {
            showDuplicate(duplicate.duplicateId);
            return;
          }
        }
        lastRequest = null;
        throw new Error(receiptError(saved));
      }
      completed = { cardId: lastRequest.op.cardId, queued: receiptStatus(saved) === 'queued' };
    } catch (error) {
      problem.textContent = errorText(error);
    } finally {
      status.textContent = '';
      pending(false);
    }
    if (completed) {
      modal.close();
      await onSaved?.(completed);
    }
  });
  return modal;
}

const allLevels = [['all', 'Tất cả level'], ...Array.from({ length: 5 }, (_, index) => [index + 1, `Level ${index + 1}`])];
const dueFilters = [['all', 'Mọi trạng thái ôn'], ['due', 'Đến hạn'], ['future', 'Chưa đến hạn']];
const missingFilters = [['all', 'Mọi tình trạng dữ liệu'], ['any', 'Thiếu dữ liệu'], ['meaning', 'Thiếu nghĩa'], ['family', 'Thiếu họ từ'], ['prepositions', 'Thiếu giới từ']];

async function commitBatches(commit, ops, progress) {
  const done = [];
  try {
    for (let offset = 0; offset < ops.length; offset += batchSize) {
      const batch = ops.slice(offset, offset + batchSize);
      const receipts = await commit(batch);
      batch.forEach((op, index) => done.push({ op, receipt: receipts[index] }));
      progress?.(done.length, ops.length);
    }
  } catch (error) {
    return { done, error };
  }
  return { done };
}

function cardSummary(card) {
  const meaning = card.note?.trim();
  const due = !card.due || card.due <= dayKey();
  const details = wordDetails(card);
  const missing = [!meaning && 'Thiếu nghĩa', !card.family?.length && 'Thiếu họ từ', !card.prepositions?.length && 'Thiếu giới từ'].filter(Boolean);
  const badges = element('div', { class: 'vlib-badges' },
    element('span', { class: 'vlib-level-tag' }, `Level ${wordLevel(card)}/5`),
    element('span', { class: due ? 'vlib-due-tag' : '' }, due ? 'Đến hạn' : `Ôn ${card.due.slice(8, 10)}/${card.due.slice(5, 7)}`),
    ...missing.map(label => element('span', { class: 'vlib-missing-tag' }, label)));
  const reference = details.family.length || details.prepositions.length
    ? element('details', { class: 'vlib-reference' }, element('summary', {}, 'Họ từ và giới từ'),
      element('ul', {}, ...details.family.map(item => element('li', {}, element('strong', { lang: 'en' }, item.word), ` (${item.part}) · ${item.note}`)),
        ...details.prepositions.map(item => element('li', {}, element('strong', { lang: 'en' }, prepositionPhrase(item)), item.meaning ? ` · ${item.meaning}` : ''))))
    : null;
  const part = familyParts[card.partOfSpeech] || card.partOfSpeech || wordTypes[wordType(card)];
  return element('div', { class: 'vlib-card-copy' },
    element('div', { class: 'vlib-card-title' }, element('h3', { lang: 'en' }, card.word), element('span', {}, String(part))),
    meaning ? element('p', {}, meaning) : null,
    card.context ? element('p', { class: 'vlib-example', lang: 'en' }, card.context) : null,
    badges, reference);
}

export function mountVocabularyLibrary(host, {
  readContext, readPage, findDuplicates, readCard, commit, openImport, openTemplates, exportLibrary, openReview,
}) {
  const root = element('section', { class: 'vlib', 'aria-label': 'Thư viện Bộ từ' });
  const title = element('h1', {}, 'Bộ từ');
  const totals = element('p', { class: 'vlib-totals' });
  const offline = element('p', { class: 'vlib-offline', role: 'status', hidden: true });
  const notice = element('div', { class: 'vlib-error', role: 'alert' });
  const progress = element('p', { class: 'vlib-status', role: 'status' });
  const toasts = element('div', { class: 'vlib-toast-stack', 'aria-live': 'polite' });
  const deckList = element('div', { class: 'vlib-decks' });
  const deckPicker = select([['', 'Tất cả thẻ']]);
  const deckHeading = element('h2', { tabindex: '-1' }, 'Tất cả thẻ');
  const deckActions = element('div', { class: 'vlib-actions vlib-deck-actions' });
  const query = input('', 300, { type: 'search', placeholder: 'Tìm theo từ hoặc nghĩa…', 'aria-label': 'Tìm theo từ hoặc nghĩa', autocomplete: 'off' });
  const levelFilter = select(allLevels, 'all');
  const dueFilter = select(dueFilters, 'all');
  const missingFilter = select(missingFilters, 'all');
  const checkedPage = check('Chọn trang này', false);
  const selectedCount = element('span', { role: 'status' });
  const bulk = element('div', { class: 'vlib-actions', role: 'group', 'aria-label': 'Thao tác với thẻ đã chọn', hidden: true });
  const selectionTools = element('div', { class: 'vlib-selection', hidden: true }, checkedPage.label, selectedCount, bulk);
  const cards = element('div', { class: 'vlib-cards' });
  const result = element('p', { class: 'vlib-status', role: 'status' });
  const previous = button('Trang trước', () => goPage(-1));
  const next = button('Trang sau', () => goPage(1));
  const pager = element('nav', { class: 'vlib-actions vlib-pager', 'aria-label': 'Trang thẻ', hidden: true }, previous, next);
  const retry = button('Tải lại', () => refresh());
  retry.hidden = true;

  let active = true;
  let context = { decks: [], cardCount: 0, dueCount: 0 };
  let activeDeckId = null;
  let queryTimer;
  let request;
  let contextRequest = 0;
  let page = 0;
  let cursors = [null];
  let current = [];
  let currentTotal = 0;
  let nextCursor = null;
  let latestOffline = false;
  let busy = false;
  const selected = new Map();
  const checkboxes = new Map();
  const toastTimers = new Set();

  const deckActionsPanel = element('details', { class: 'vlib-deck-panel', open: true }, element('summary', {}, 'Danh sách bộ'), deckList);
  const allDue = element('span', { class: 'vr-due-badge' }, '0');
  const reviewAll = button('Ôn tập', () => external(openReview, { deckId: null }), 'vlib-primary');
  reviewAll.append(allDue);
  const toolbar = element('div', { class: 'vlib-actions vlib-toolbar' },
    reviewAll, button('Thêm thẻ', () => editCard()),
    button('Tạo bộ', () => editDeck()),
    button('Nhập thẻ', () => external(openImport, { deckId: activeDeckId }, true)),
    button('Thêm bộ mẫu vào thư viện', () => external(openTemplates, { deckId: activeDeckId }, true)),
    button('Xuất thẻ', () => showExport()));
  root.append(element('header', { class: 'vlib-header' }, element('div', {}, title, totals), toolbar), offline, notice, retry, progress,
    element('div', { class: 'vlib-layout' }, deckActionsPanel,
      element('section', { class: 'vlib-list-panel', 'aria-label': 'Danh sách thẻ' },
        element('div', { class: 'vlib-list-title' }, deckHeading, deckActions),
        element('div', { class: 'vlib-filters' }, query,
          field('Bộ từ', deckPicker), field('Level', levelFilter), field('Ngày ôn', dueFilter), field('Dữ liệu', missingFilter)),
        result, selectionTools, cards, pager)), toasts);
  host.append(root);

  function showNotice(message = '', retryable = false) {
    notice.textContent = message;
    retry.hidden = !retryable;
  }

  function showToast(message, undo) {
    if (!active) return;
    const toast = element('div', { class: 'vlib-toast' }, element('p', {}, message));
    let timer;
    const remove = () => {
      if (toast.contains(document.activeElement)) deckHeading.focus({ preventScroll: true });
      toast.remove();
      clearTimeout(timer);
      toastTimers.delete(timer);
    };
    if (undo) toast.append(button('Hoàn tác', async event => {
      const action = event.currentTarget;
      if (busy) return;
      clearTimeout(timer);
      action.disabled = true;
      try {
        const outcome = await saveBatch(undo);
        if (outcome?.error) throw outcome.error;
        showToast(outcome?.queued ? 'Đã đưa yêu cầu hoàn tác vào hàng đợi.' : 'Đã hoàn tác.');
      } catch (error) {
        showNotice(errorText(error), true);
      } finally {
        remove();
      }
    }));
    toasts.append(toast);
    timer = setTimeout(remove, 8000);
    toastTimers.add(timer);
  }

  function renderOffline() {
    const state = latestOffline || context.offline;
    offline.hidden = !state;
    if (state) offline.textContent = typeof state === 'string' ? state : 'Đang xem dữ liệu ngoại tuyến. Kết quả có thể chưa đầy đủ.';
  }

  function getDeck(id) {
    return context.decks.find(deck => deck.id === id);
  }

  function deckTile(deck) {
    const link = button(deck.name, () => chooseDeck(deck.id), 'vlib-deck-tile', {
      'aria-current': activeDeckId === deck.id ? 'true' : null,
    });
    link.append(element('span', { class: 'vlib-deck-stats' },
      `${deck.cardCount} thẻ · ${deck.dueCount} đến hạn`,
      isSystem(deck) ? element('span', { class: 'vlib-system-label' }, 'Bộ hệ thống') : null));
    if (deck.levels) link.append(levelBar(deck.levels));
    return link;
  }

  function renderContext() {
    totals.textContent = `${context.cardCount} thẻ · ${context.dueCount} đến hạn hôm nay`;
    allDue.textContent = String(context.dueCount);
    reviewAll.setAttribute('aria-label', `Ôn tập tất cả thẻ · ${context.dueCount} thẻ đến hạn`);
    setOptions(deckPicker, [['', 'Tất cả thẻ'], ...context.decks.map(deck => [deck.id, deck.name])], activeDeckId ?? '');
    deckList.replaceChildren(deckTile({ id: null, name: 'Tất cả thẻ', cardCount: context.cardCount, dueCount: context.dueCount }),
      ...context.decks.map(deckTile));
    const deck = getDeck(activeDeckId);
    deckHeading.textContent = deck?.name ?? 'Tất cả thẻ';
    deckActions.replaceChildren();
    if (deck) deckActions.append(button('Ôn tập', () => external(openReview, { deckId: deck.id }), 'vlib-primary',
      { 'aria-label': `Ôn tập bộ ${deck.name}` }));
    if (deck && !isSystem(deck)) {
      const order = context.decks.filter(item => !isSystem(item));
      const index = order.findIndex(item => item.id === deck.id);
      deckActions.append(button('Đổi tên', () => editDeck(deck)),
        button('Lên', () => reorderDeck(order, index, index - 1), '', { 'aria-label': 'Đưa bộ lên', disabled: index === 0 }),
        button('Xuống', () => reorderDeck(order, index, index + 1), '', { 'aria-label': 'Đưa bộ xuống', disabled: index === order.length - 1 }),
        button('Xóa bộ', () => deleteDeck(deck), 'vlib-danger-quiet'));
    }
    renderOffline();
  }

  function updateSelection() {
    const checks = current.map(card => selected.has(card.id));
    checkedPage.control.checked = checks.length > 0 && checks.every(Boolean);
    checkedPage.control.indeterminate = checks.some(Boolean) && !checkedPage.control.checked;
    selectionTools.hidden = !current.length && !selected.size;
    checkedPage.label.hidden = !current.length;
    for (const [id, control] of checkboxes) control.checked = selected.has(id);
    selectedCount.textContent = selected.size ? `Đã chọn ${selected.size} thẻ` : '';
    bulk.hidden = !selected.size;
  }

  function renderCards() {
    checkboxes.clear();
    const deck = getDeck(activeDeckId);
    const entries = current.map(card => {
      if (selected.has(card.id)) selected.set(card.id, card);
      const tick = check(`Chọn ${card.word}`, selected.has(card.id));
      tick.label.classList.add('vlib-card-check');
      tick.label.querySelector('span').className = 'vlib-sr-only';
      checkboxes.set(card.id, tick.control);
      tick.control.addEventListener('change', () => {
        if (tick.control.checked) selected.set(card.id, card);
        else selected.delete(card.id);
        updateSelection();
      });
      const footer = element('div', { class: 'vlib-actions vlib-card-actions' },
        button('Sửa', () => editCard(card), '', { 'aria-label': `Sửa ${card.word}` }),
        button('Xóa thẻ', () => confirmCards('delete', [card]), 'vlib-danger-quiet', { 'aria-label': `Xóa thẻ ${card.word}` }));
      if (deck && !isSystem(deck)) footer.insertBefore(button('Gỡ khỏi bộ này', () => confirmCards('unlink', [card])), footer.lastChild);
      return element('article', { class: 'vlib-card', 'data-card-id': card.id }, tick.label, cardSummary(card), footer);
    });
    cards.replaceChildren(...entries);
    result.textContent = current.length
      ? `${50 * page + 1}–${50 * page + current.length} / ${currentTotal} thẻ`
      : currentTotal ? `${currentTotal} thẻ` : 'Chưa tìm thấy thẻ.';
    previous.disabled = page === 0;
    next.disabled = nextCursor == null;
    pager.hidden = page === 0 && nextCursor == null;
    bulk.replaceChildren(button('Thêm vào bộ khác', () => chooseTarget('link')));
    if (deck) bulk.append(button('Chuyển sang bộ khác', () => chooseTarget('move')));
    if (deck && !isSystem(deck)) bulk.append(button('Gỡ khỏi bộ này', () => confirmCards('unlink', [...selected.values()])));
    bulk.append(button('Xóa thẻ', () => confirmCards('delete', [...selected.values()]), 'vlib-danger-quiet'),
      button('Bỏ chọn', () => {
        selected.clear();
        updateSelection();
      }));
    updateSelection();
  }

  function readFilters(signal) {
    return { query: query.value.trim(), deckId: activeDeckId,
      level: levelFilter.value === 'all' ? 'all' : Number(levelFilter.value),
      due: dueFilter.value, missing: missingFilter.value, after: cursors[page], signal };
  }

  function invalidatePage() {
    clearTimeout(queryTimer);
    request?.abort();
    request = null;
  }

  async function loadPage({ focus = false } = {}) {
    if (!active) return;
    invalidatePage();
    const controller = new AbortController();
    request = controller;
    cards.setAttribute('aria-busy', 'true');
    cards.inert = true;
    selectionTools.inert = true;
    previous.disabled = true;
    next.disabled = true;
    result.textContent = 'Đang tải thẻ…';
    try {
      const data = await readPage(readFilters(controller.signal));
      if (!active || request !== controller) return;
      if (!data.cards.length && page) {
        resetPages(false);
        await loadPage({ focus });
        return;
      }
      current = data.cards;
      currentTotal = data.total;
      nextCursor = data.next;
      latestOffline = data.offline;
      renderOffline();
      renderCards();
      if (focus) deckHeading.focus();
    } catch (error) {
      if (!active || request !== controller || error?.name === 'AbortError') return;
      current = [];
      currentTotal = 0;
      nextCursor = null;
      cards.replaceChildren();
      selectionTools.hidden = true;
      pager.hidden = true;
      result.textContent = '';
      showNotice(errorText(error), true);
    } finally {
      if (active && request === controller) {
        request = null;
        cards.removeAttribute('aria-busy');
        cards.inert = false;
        selectionTools.inert = false;
      }
    }
  }

  function resetPages(clearSelection = true) {
    page = 0;
    cursors = [null];
    if (clearSelection) selected.clear();
    updateSelection();
  }

  async function refresh() {
    if (!active) return;
    const version = ++contextRequest;
    showNotice();
    try {
      const data = await readContext();
      if (!active || version !== contextRequest) return;
      context = data;
      if (activeDeckId && !getDeck(activeDeckId)) activeDeckId = null;
      renderContext();
    } catch (error) {
      if (!active || version !== contextRequest) return;
      showNotice(errorText(error), true);
    }
    resetPages(false);
    await loadPage();
  }

  function changeFilter(debounce = false) {
    invalidatePage();
    showNotice();
    resetPages();
    cards.inert = true;
    selectionTools.inert = true;
    previous.disabled = true;
    next.disabled = true;
    if (debounce) queryTimer = setTimeout(() => loadPage(), 300);
    else void loadPage();
  }

  function chooseDeck(id) {
    if (id === activeDeckId) return;
    activeDeckId = id;
    renderContext();
    changeFilter();
    deckHeading.focus({ preventScroll: true });
  }

  function goPage(direction) {
    if (direction === 1) cursors[page + 1] = nextCursor;
    page += direction;
    showNotice();
    void loadPage({ focus: true });
  }

  query.addEventListener('input', event => {
    if (!event.isComposing) changeFilter(true);
  });
  query.addEventListener('compositionend', () => changeFilter(true));
  deckPicker.addEventListener('change', () => chooseDeck(deckPicker.value || null));
  for (const control of [levelFilter, dueFilter, missingFilter]) control.addEventListener('change', () => changeFilter());
  checkedPage.control.addEventListener('change', () => {
    for (const card of current) {
      if (checkedPage.control.checked) selected.set(card.id, card);
      else selected.delete(card.id);
    }
    updateSelection();
  });

  async function external(action, args, reload = false) {
    if (busy) return;
    showNotice();
    try {
      await action(args);
      if (reload) await refresh();
    } catch (error) {
      if (active) showNotice(errorText(error), true);
    }
  }

  async function saveBatch(ops, { step, refreshWhenDone = true } = {}) {
    if (busy || !ops.length) return;
    busy = true;
    const update = (done, total) => {
      const label = `Đang lưu ${done}/${total} thao tác…`;
      progress.textContent = label;
      step?.(label);
    };
    update(0, ops.length);
    try {
      const result = await commitBatches(commit, ops, update);
      const saved = result.done.filter(({ receipt }) => accepted.has(receiptStatus(receipt)));
      const refused = result.done.find(({ receipt }) => !accepted.has(receiptStatus(receipt)));
      const error = result.error ?? (refused ? new Error(receiptError(refused.receipt)) : undefined);
      if (refreshWhenDone && saved.length) await refresh();
      return { saved, error, queued: saved.some(({ receipt }) => receiptStatus(receipt) === 'queued') };
    } finally {
      busy = false;
      progress.textContent = '';
    }
  }

  async function editCard(card) {
    if (!active || busy) return;
    try {
      await openLibraryCardEditor(root, { card, defaults: { deckId: activeDeckId }, readContext, findDuplicates, readCard, commit,
        returnFocus: () => deckHeading.focus({ preventScroll: true }),
        onSaved: async ({ queued }) => {
          showToast(queued ? 'Đã đưa thay đổi vào hàng đợi đồng bộ.' : 'Đã lưu thẻ.');
          await refresh();
        },
      });
    } catch (error) {
      if (active) showNotice(errorText(error), true);
    }
  }

  function editDeck(deck) {
    if (busy) return;
    const editor = createForm(root, deck ? 'Đổi tên bộ từ' : 'Tạo bộ từ', deck ? 'Lưu tên' : 'Tạo bộ',
      { returnFocus: () => deckHeading.focus({ preventScroll: true }) });
    const name = input(deck?.name, 60, { required: true });
    editor.controls.append(field('Tên bộ từ', name));
    name.focus();
    let lastRequest;
    editor.form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      editor.problem.textContent = '';
      const value = name.value.trim();
      if (!wordKey(value)) {
        editor.problem.textContent = 'Nhập tên bộ từ.';
        return;
      }
      if (context.decks.some(item => item.id !== deck?.id && wordKey(item.name) === wordKey(value))) {
        editor.problem.textContent = 'Tên bộ từ này đã có trong thư viện.';
        return;
      }
      if (lastRequest?.name !== value) lastRequest = { name: value, op: operation(deck ? 'deck-edit' : 'deck-create', {
        deckId: deck?.id ?? crypto.randomUUID(), version: deck?.version, value: { name: value },
      }) };
      editor.pending(true);
      try {
        const outcome = await saveBatch([lastRequest.op], { step: label => { editor.status.textContent = label; } });
        if (outcome.error) throw outcome.error;
        editor.modal.close();
        showToast(outcome.queued ? 'Đã đưa thay đổi vào hàng đợi đồng bộ.' : deck ? 'Đã đổi tên bộ từ.' : 'Đã tạo bộ từ.');
      } catch (error) {
        editor.problem.textContent = errorText(error);
      } finally {
        editor.status.textContent = '';
        editor.pending(false);
      }
    });
  }

  async function reorderDeck(order, from, to) {
    if (busy || to < 0 || to >= order.length) return;
    const reordered = [...order];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    const cleanOrder = order.every((deck, index) => index === 0 || Number(deck.sortOrder) > Number(order[index - 1].sortOrder));
    const changes = cleanOrder ? [from, to] : reordered.map((_, index) => index);
    const ops = changes.map(index => {
      const deck = reordered[index];
      return operation('deck-edit', { deckId: deck.id, version: deck.version,
        value: { name: deck.name, sortOrder: cleanOrder ? order[index].sortOrder : index + 1 } });
    });
    deckHeading.focus({ preventScroll: true });
    const outcome = await saveBatch(ops);
    if (outcome.error) showNotice(errorText(outcome.error), true);
    else showToast(outcome.queued ? 'Đã đưa thứ tự mới vào hàng đợi đồng bộ.' : 'Đã sắp xếp bộ từ.');
  }

  function submitOperations(editor, makeOps, { undo, message }) {
    let remaining;
    const saved = [];
    let queued = false;
    editor.form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      editor.problem.textContent = '';
      const ops = remaining ?? makeOps();
      if (!ops.length) return;
      editor.pending(true);
      try {
        const outcome = await saveBatch(ops, { step: label => { editor.status.textContent = label; } });
        queued ||= outcome.queued;
        saved.push(...outcome.saved);
        const committed = new Set(outcome.saved.map(({ op }) => op.id));
        for (const { op } of outcome.saved) if (op.cardId) selected.delete(op.cardId);
        updateSelection();
        const reversals = undo ? undo(outcome.saved) : [];
        if (reversals.length) showToast(message(outcome.saved.length, outcome.queued), reversals);
        if (outcome.error) {
          remaining = ops.filter(op => !committed.has(op.id));
          editor.problem.textContent = `${saved.length ? `Đã lưu ${saved.length} thao tác. ` : ''}${errorText(outcome.error)}`;
          return;
        }
        editor.modal.close();
        if (!reversals.length) showToast(message(saved.length, queued));
      } finally {
        editor.status.textContent = '';
        editor.pending(false);
      }
    });
  }

  function deleteDeck(deck) {
    if (busy) return;
    const editor = createForm(root, 'Xóa bộ từ', 'Xóa bộ', { danger: true, returnFocus: () => deckHeading.focus() });
    editor.controls.append(element('p', {}, `Xóa “${deck.name}” sẽ gỡ ${deck.cardCount} thẻ khỏi bộ. Thẻ đang chỉ thuộc bộ này sẽ được đưa vào Chưa phân loại. Bạn có 8 giây để hoàn tác.`));
    submitOperations(editor, () => [operation('deck-delete', { deckId: deck.id, version: deck.version })], {
      message: (count, queued) => queued ? `Đã đưa yêu cầu xóa bộ (${deck.cardCount} thẻ bị ảnh hưởng) vào hàng đợi.` : `Đã xóa “${deck.name}”. ${deck.cardCount} thẻ bị ảnh hưởng.`,
      undo: saved => saved.map(({ receipt }) => operation('deck-restore', { deckId: deck.id, version: receipt?.version ?? Number(deck.version) + 1 })),
    });
  }

  function confirmCards(kind, rows) {
    if (busy || !rows.length) return;
    const deleting = kind === 'delete';
    const deckId = activeDeckId;
    const editor = createForm(root, deleting ? 'Xóa thẻ khỏi mọi bộ' : 'Gỡ thẻ khỏi bộ này',
      deleting ? 'Xóa thẻ' : 'Gỡ khỏi bộ này', { danger: deleting, returnFocus: () => deckHeading.focus() });
    editor.controls.append(element('p', {}, deleting
      ? `${rows.length} thẻ sẽ biến mất khỏi mọi bộ. Bạn có 8 giây để hoàn tác.`
      : `${rows.length} thẻ sẽ được gỡ khỏi “${getDeck(deckId)?.name}”. Thẻ đang chỉ thuộc bộ này sẽ được đưa vào Chưa phân loại.`));
    submitOperations(editor, () => rows.map(card => operation(kind, {
      cardId: card.id, version: deleting ? card.contentVersion : undefined, deckId: deleting ? undefined : deckId,
    })), {
      message: (count, queued) => queued ? `Đã đưa thay đổi cho ${count} thẻ vào hàng đợi.` : deleting ? `Đã xóa ${count} thẻ.` : `Đã gỡ ${count} thẻ khỏi bộ.`,
      undo: deleting ? saved => saved.map(({ op, receipt }) => operation('restore', { cardId: op.cardId, version: receipt?.version ?? Number(op.version) + 1 })) : null,
    });
  }

  function chooseTarget(kind) {
    if (busy || !selected.size) return;
    const rows = [...selected.values()];
    const isMove = kind === 'move';
    const fromDeckId = activeDeckId;
    const editor = createForm(root, isMove ? 'Chuyển sang bộ khác' : 'Thêm vào bộ khác', isMove ? 'Chuyển thẻ' : 'Thêm vào bộ');
    const destinations = context.decks.filter(deck => deck.id !== fromDeckId && !isSystem(deck));
    if (!destinations.length) {
      editor.controls.append(element('p', {}, 'Tạo một bộ từ khác để chọn làm bộ đích.'));
      editor.submit.disabled = true;
      return;
    }
    const target = select(destinations.map(deck => [deck.id, deck.name]));
    editor.controls.append(element('p', {}, `Đã chọn ${rows.length} thẻ.`), field('Bộ đích', target));
    target.focus();
    submitOperations(editor, () => rows.map(card => operation(kind, {
      cardId: card.id, deckId: target.value, fromDeckId: isMove ? fromDeckId : undefined,
    })), {
      message: (count, queued) => queued ? `Đã đưa thay đổi cho ${count} thẻ vào hàng đợi.` : isMove ? `Đã chuyển ${count} thẻ.` : `Đã thêm ${count} thẻ vào bộ.`,
    });
  }

  function showExport() {
    if (busy) return;
    const editor = createForm(root, 'Xuất thẻ', 'Tải xuống');
    const target = select([['', 'Toàn bộ thư viện'], ...context.decks.map(deck => [deck.id, deck.name])], activeDeckId ?? '');
    const format = select([['json', 'JSON'], ['csv', 'CSV']]);
    const schedule = check('Kèm level và ngày ôn', false);
    format.addEventListener('change', () => {
      schedule.control.disabled = format.value !== 'json';
      schedule.label.hidden = schedule.control.disabled;
    });
    editor.controls.append(field('Phạm vi', target), field('Định dạng', format), schedule.label);
    target.focus();
    editor.form.addEventListener('submit', async event => {
      event.preventDefault();
      editor.pending(true);
      editor.problem.textContent = '';
      editor.status.textContent = 'Đang chuẩn bị tệp…';
      try {
        await exportLibrary({ deckId: target.value || null, format: format.value, includeSchedule: !schedule.control.disabled && schedule.control.checked });
        editor.modal.close();
      } catch (error) {
        editor.problem.textContent = errorText(error);
      } finally {
        editor.status.textContent = '';
        editor.pending(false);
      }
    });
  }

  totals.textContent = 'Đang tải thư viện…';
  void refresh();
  return {
    refresh,
    destroy() {
      active = false;
      invalidatePage();
      for (const timer of toastTimers) clearTimeout(timer);
      root.remove();
    },
  };
}
