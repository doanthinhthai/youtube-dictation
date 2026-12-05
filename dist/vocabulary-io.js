import { dayKey, tokens } from './core.js';
import { vocabularyIdentity, wordKey, wordLevel, wordTypes } from './vocabulary.js';

export const vocabularyImportLimit = 5000;
const batchSize = 200;
const batchBytes = 800000;
const format = 'dicta-vocabulary';
const systemDeckName = 'Chưa phân loại';
const columns = ['word', 'part', 'meaning', 'example', 'deck', 'family', 'prepositions'];
const cardFields = {
  word: 80, partOfSpeech: 40, note: 300, context: 500, kind: 40,
  source: 100, lessonId: 150, topic: 60,
};
const familyFields = { word: 80, part: 40, note: 300 };
const prepositionFields = { prompt: 500, answer: 80, phrase: 300, meaning: 300 };
const scheduleFields = ['level', 'stage', 'due', 'lastReviewed'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const select = (value, fields) => Object.fromEntries(fields.filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]]));
const blank = value => value == null || typeof value === 'string' && !value.trim() || Array.isArray(value) && !value.length;

function validateText(value, field, limit, required = false) {
  if (value == null && !required) return;
  if (typeof value !== 'string' || /[\u0000\uD800-\uDFFF]/u.test(value)) throw new Error(`Trường ${field} phải là văn bản hợp lệ.`);
  if (required && !wordKey(value)) throw new Error(`Trường ${field} không được để trống.`);
  if ([...value].length > limit) throw new Error(`Trường ${field} vượt quá ${limit} ký tự.`);
}

function validateId(value) {
  validateText(value, 'id', 150, true);
  if (['__proto__', 'constructor', 'prototype'].includes(value)) throw new Error('ID thẻ không hợp lệ.');
}

function validateDetails(items, field, fields, required) {
  if (items == null) return;
  if (!Array.isArray(items) || items.length > 8) throw new Error(`Trường ${field} phải là mảng có tối đa 8 mục.`);
  for (const item of items) {
    if (!object(item) || Object.keys(item).some(key => !Object.hasOwn(fields, key))) {
      throw new Error(`Mục ${field} có trường không hợp lệ.`);
    }
    for (const [key, limit] of Object.entries(fields)) validateText(item[key], `${field}.${key}`, limit, required.includes(key));
    if (field === 'prepositions' && (!item.prompt.includes('___') || (item.phrase == null) !== (item.meaning == null))) {
      throw new Error('Mỗi mẫu giới từ cần chỗ trống ___ và phải có cả cụm lẫn nghĩa nếu điền một trong hai.');
    }
  }
}

function cardValue(card) {
  if (!object(card)) throw new Error('Thẻ phải là một đối tượng JSON.');
  const value = select(card, [...Object.keys(cardFields), 'family', 'prepositions']);
  for (const [key, limit] of Object.entries(cardFields)) validateText(value[key], key, limit, key === 'word');
  if (!tokens(value.word).length) throw new Error('Trường word cần có từ tiếng Anh.');
  if (value.kind && !Object.hasOwn(wordTypes, value.kind)) throw new Error('Trường kind không hợp lệ.');
  validateDetails(value.family, 'family', familyFields, ['word', 'part', 'note']);
  validateDetails(value.prepositions, 'prepositions', prepositionFields, ['prompt', 'answer']);
  return value;
}

function dateKey(value) {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function validateSchedule(schedule) {
  for (const [field, min, max] of [['level', 1, 5], ['stage', 0, 32767]]) {
    const value = schedule[field];
    if (value != null && (!Number.isInteger(value) || value < min || value > max)) throw new Error(`Trường ${field} phải là số nguyên từ ${min} đến ${max}.`);
  }
  for (const field of ['due', 'lastReviewed']) {
    if (schedule[field] != null && !dateKey(schedule[field])) throw new Error(`Ngày ${field} phải có dạng YYYY-MM-DD và tồn tại trên lịch.`);
  }
  return schedule;
}

function checkRowLimit(length) {
  if (length > vocabularyImportLimit) throw new Error('Mỗi lần nhập hỗ trợ tối đa 5.000 dòng dữ liệu.');
}

function readDelimited(text, delimiter) {
  const records = [];
  let cells = [], value = '', quoted = false, closed = false, message;
  let line = 1, start = 1;
  function pushCell() {
    cells.push(value);
    value = '';
    closed = false;
  }
  function pushRecord() {
    pushCell();
    if (message || cells.some(cell => cell.trim())) records.push({ cells, line: start, message });
    cells = [];
    message = undefined;
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '\r' || char === '\n') {
      const newline = text.startsWith('\r\n', index) ? '\r\n' : char;
      index += newline.length - 1;
      line++;
      if (quoted) value += newline;
      else {
        pushRecord();
        if (records.length > vocabularyImportLimit + 1) return records;
        start = line;
      }
    } else if (quoted) {
      if (char !== '"') value += char;
      else if (text[index + 1] === '"') {
        value += char;
        index++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === delimiter) pushCell();
    else if (closed) {
      if (char !== ' ' && char !== '\t') message = 'Ký tự thừa sau ô có ngoặc kép.';
    } else if (char === '"' && !value.trim()) {
      value = '';
      quoted = true;
    } else value += char;
  }
  if (quoted) message = 'Ô thiếu dấu đóng ngoặc kép.';
  pushRecord();
  return records;
}

const headerAliases = { headword: 'word', partofspeech: 'part', note: 'meaning', context: 'example', part_of_speech: 'part' };

function getHeader(cells) {
  const names = cells.map(cell => {
    const key = wordKey(cell);
    return Object.hasOwn(headerAliases, key) ? headerAliases[key] : key;
  });
  return names.includes('word') && names.every(name => columns.includes(name)) ? names : null;
}

function detectDelimited(text) {
  return [',', ';', '\t'].map(delimiter => {
    const records = readDelimited(text, delimiter);
    const header = !records[0]?.message && getHeader(records[0]?.cells ?? []);
    const sample = records.slice(header ? 1 : 0, 30);
    const widths = new Map();
    for (const { cells, message } of sample) {
      if (!message && cells.length > 1 && cells.length <= columns.length) widths.set(cells.length, (widths.get(cells.length) ?? 0) + 1);
    }
    const consistency = Math.max(0, ...widths.values()) / Math.max(1, sample.length);
    const widest = Math.max(0, ...widths.keys());
    const score = (header?.length > 1 ? 100 : 0) + consistency * 10 + widest;
    return { records, header, score };
  }).sort((a, b) => b.score - a.score)[0];
}

function readCsvDetails(value, field) {
  if (!value) return undefined;
  try { return JSON.parse(value); }
  catch { throw new Error(`Trường ${field} cần chứa một mảng JSON hợp lệ.`); }
}

function parseDelimitedImport(text) {
  const { records, header } = detectDelimited(text);
  const data = header ? records.slice(1) : records;
  checkRowLimit(data.length);
  if (header && new Set(header).size !== header.length) throw new Error('Tiêu đề CSV có cột bị lặp.');
  const rows = [], errors = [], decks = new Map();
  for (const { cells, line, message } of data) {
    try {
      if (message) throw new Error(message);
      const names = header || columns;
      if (cells.length > names.length) throw new Error(`Dòng có nhiều hơn ${names.length} cột.`);
      const fields = Object.fromEntries(cells.map((cell, index) => [names[index], cell]));
      const card = { word: fields.word?.trim(), partOfSpeech: fields.part?.trim() ?? '',
        note: fields.meaning ?? '', context: fields.example ?? '' };
      for (const field of ['family', 'prepositions']) {
        if (fields[field]?.trim()) card[field] = readCsvDetails(fields[field], field);
      }
      const value = cardValue(card);
      const name = fields.deck?.trim();
      validateText(name, 'deck', 60);
      const key = wordKey(name);
      if (name && !decks.has(key)) decks.set(key, { id: key, name, kind: key === wordKey(systemDeckName) ? 'system' : 'user', sortOrder: decks.size });
      rows.push({ line, value, decks: name ? [decks.get(key)] : [] });
    } catch (error) { errors.push({ line, message: error.message }); }
  }
  return { rows, errors, decks: [...decks.values()] };
}

function parseJsonImport(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('Tệp JSON không đọc được.'); }
  if (data?.format !== format || data.version !== 1 || !Array.isArray(data.cards)
    || ['decks', 'memberships', 'schedules'].some(field => Object.hasOwn(data, field) && !Array.isArray(data[field]))) {
    throw new Error('Tệp phải dùng định dạng dicta-vocabulary phiên bản 1.');
  }
  const isLegacy = data.mode === 'legacy' && !data.cards.length && Array.isArray(data.legacyWords);
  const cards = isLegacy ? data.legacyWords : data.cards;
  checkRowLimit(cards.length);
  const decks = new Map(), links = new Map(), schedules = new Map();
  const rows = [], errors = [], seenIds = new Set();
  const deletedDecks = new Set((data.decks ?? []).filter(deck => deck?.deletedAt || deck?.deleted_at).map(deck => deck.id));
  const deletedCards = new Set(cards.filter(card => card?.deletedAt || card?.deleted_at).map(card => card.id));
  for (const raw of data.decks ?? []) {
    if (deletedDecks.has(raw?.id)) continue;
    const deck = { id: raw?.id, name: raw?.name, kind: raw?.kind ?? 'user', sortOrder: raw?.sortOrder ?? raw?.sort_order ?? 0 };
    validateText(deck.id, 'decks.id', 150, true);
    validateText(deck.name, 'decks.name', 60, true);
    if (!['system', 'user'].includes(deck.kind) || !Number.isInteger(deck.sortOrder) || decks.has(deck.id)) {
      throw new Error('ID, loại hoặc thứ tự bộ từ trong JSON không hợp lệ.');
    }
    if (deck.kind === 'system' && deck.name !== systemDeckName) throw new Error(`Tên bộ hệ thống phải là ${systemDeckName}.`);
    decks.set(deck.id, deck);
  }
  for (const entry of data.memberships ?? []) {
    const cardId = entry?.cardId ?? entry?.card_id;
    const deckId = entry?.deckId ?? entry?.deck_id;
    if (deletedCards.has(cardId) || deletedDecks.has(deckId)) continue;
    validateId(cardId);
    if (!links.has(cardId)) links.set(cardId, new Set());
    links.get(cardId).add(deckId);
  }
  for (const entry of data.schedules ?? []) {
    const cardId = entry?.cardId ?? entry?.card_id;
    if (deletedCards.has(cardId)) continue;
    validateId(cardId);
    if (schedules.has(cardId)) throw new Error(`Thẻ ${cardId} có nhiều lịch ôn trong JSON.`);
    schedules.set(cardId, {
      ...select(entry, scheduleFields),
      ...(Object.hasOwn(entry, 'legacy_stage') ? { stage: entry.legacy_stage } : {}),
      ...(Object.hasOwn(entry, 'last_reviewed') ? { lastReviewed: entry.last_reviewed } : {}),
    });
  }
  for (const [index, raw] of cards.entries()) {
    if (raw?.deletedAt || raw?.deleted_at) continue;
    const line = index + 1;
    try {
      const cardId = raw?.id;
      if (cardId != null) {
        validateId(cardId);
        if (seenIds.has(cardId)) throw new Error('ID thẻ lặp trong cùng tệp.');
        seenIds.add(cardId);
      }
      const value = cardValue(raw?.headword == null ? raw : { ...raw, word: raw.headword,
        note: raw.meaning, partOfSpeech: raw.part_of_speech, context: raw.example, lessonId: raw.lesson_id });
      const cardDecks = [...(links.get(cardId) ?? [])].map(deckId => {
        if (!decks.has(deckId)) throw new Error(`Thẻ tham chiếu đến bộ ${deckId} không tồn tại.`);
        return decks.get(deckId);
      });
      if (isLegacy && value.topic) {
        const id = wordKey(value.topic);
        if (!decks.has(id)) decks.set(id, { id, name: value.topic, kind: 'user', sortOrder: decks.size });
        cardDecks.push(decks.get(id));
      }
      const schedule = schedules.get(cardId) ?? (isLegacy ? select(raw, scheduleFields) : {});
      rows.push({ line, value, cardId, decks: cardDecks,
        ...(Object.keys(schedule).length ? { schedule: validateSchedule(schedule) } : {}) });
    } catch (error) { errors.push({ line, message: error.message }); }
  }
  for (const cardId of new Set([...links.keys(), ...schedules.keys()])) {
    if (!seenIds.has(cardId)) throw new Error(`Tệp JSON tham chiếu đến thẻ ${cardId} không tồn tại.`);
  }
  return { rows, errors, decks: [...decks.values()] };
}

export function parseVocabularyImport(input) {
  const text = String(input ?? '').replace(/^\uFEFF/, '');
  return text.trimStart().startsWith('{') ? parseJsonImport(text) : parseDelimitedImport(text);
}

export function splitVocabularyBackup(input) {
  const text = input.replace(/^\uFEFF/, '');
  if (!text.trimStart().startsWith('{')) return null;
  let backup;
  try { backup = JSON.parse(text); } catch { return null; }
  if (backup?.format !== format || backup.version !== 1 || !Array.isArray(backup.cards)
    || backup.cards.length <= vocabularyImportLimit) return null;
  if (backup.cards.length > 20000) throw new Error('Bản sao vượt quá 20.000 thẻ.');

  const chunks = [];
  const indexes = new Map();
  for (let offset = 0; offset < backup.cards.length; offset += vocabularyImportLimit) {
    const cards = backup.cards.slice(offset, offset + vocabularyImportLimit);
    const part = { ...backup, cards, memberships: [], schedules: [] };
    for (const card of cards) {
      if (card?.id == null) continue;
      validateId(card.id);
      if (indexes.has(card.id)) throw new Error('ID thẻ lặp trong bản sao.');
      indexes.set(card.id, part);
    }
    chunks.push(part);
  }
  for (const key of ['memberships', 'schedules']) {
    if (Object.hasOwn(backup, key) && !Array.isArray(backup[key])) {
      throw new Error(`Trường ${key} phải là một mảng.`);
    }
    for (const link of backup[key] ?? []) {
      const part = indexes.get(link?.cardId ?? link?.card_id);
      if (!part) throw new Error('Bản sao tham chiếu đến thẻ không tồn tại.');
      part[key].push(link);
    }
  }
  return chunks.map(chunk => JSON.stringify(chunk));
}

export function previewVocabularyImport(parsed, existing = [], serverMatches = []) {
  const identities = new Map(), headwords = new Set(), occupiedCardIds = new Set();
  for (const card of existing) {
    occupiedCardIds.add(card.id);
    if (card.deletedAt) continue;
    identities.set(vocabularyIdentity(card), card.id);
    headwords.add(wordKey(card.word));
  }
  for (const [index, { duplicateId, similarId }] of serverMatches.entries()) {
    const row = parsed.rows[index];
    if (!row) break;
    if (duplicateId) {
      occupiedCardIds.add(duplicateId);
      identities.set(vocabularyIdentity(row.value), duplicateId);
    }
    if (similarId) occupiedCardIds.add(similarId);
    if (duplicateId || similarId) headwords.add(wordKey(row.value.word));
  }
  let duplicateCount = 0, sameHeadwordCount = 0;
  const rows = parsed.rows.map(row => {
    const identity = vocabularyIdentity(row.value), headword = wordKey(row.value.word);
    if (identities.has(identity)) {
      duplicateCount++;
      return { ...row, status: 'duplicate', existingCardId: identities.get(identity) };
    }
    const sameHeadword = headwords.has(headword);
    sameHeadwordCount += Number(sameHeadword);
    identities.set(identity, undefined);
    headwords.add(headword);
    return { ...row, status: sameHeadword ? 'same-headword' : 'new' };
  });
  return { ...parsed, rows, occupiedCardIds: [...occupiedCardIds], validCount: rows.length,
    newCount: rows.length - duplicateCount, duplicateCount, sameHeadwordCount };
}

function offsetDate(today, offset) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  const due = date.toISOString().slice(0, 10);
  if (!dateKey(due)) throw new Error('Ngày rải ôn vượt phạm vi hỗ trợ.');
  return due;
}

export function createVocabularyImportJob(preview, { resolveDeckId = deck => deck.id, targetDeckIds = [], fillMissing = false,
  preserveSchedule = false, spread = 20, today = dayKey(), id = () => crypto.randomUUID() } = {}) {
  if (!Number.isInteger(spread) || spread < 0 || spread > vocabularyImportLimit) throw new Error('Số thẻ ôn mỗi ngày cần là số nguyên từ 1 đến 5.000 hoặc 0 để tắt.');
  if (spread && !dateKey(today)) throw new Error('Ngày bắt đầu ôn không hợp lệ.');
  const grouped = new Map(), occupied = new Set(preview.occupiedCardIds);
  let spreadIndex = 0;
  for (const row of preview.rows) {
    const identity = vocabularyIdentity(row.value);
    const rowDeckIds = row.decks.map(resolveDeckId).filter(Boolean);
    const existing = grouped.get(identity);
    if (existing) {
      for (const deckId of rowDeckIds) existing.deckIds.add(deckId);
      if (fillMissing) {
        for (const [key, value] of Object.entries(row.value)) {
          if (blank(existing.value[key]) && !blank(value)) existing.value[key] = value;
        }
      }
      continue;
    }
    const cardId = row.existingCardId ?? (row.cardId && !occupied.has(row.cardId) ? row.cardId : id());
    occupied.add(cardId);
    const keepSchedule = Boolean(preserveSchedule && row.schedule && !row.existingCardId);
    const timing = keepSchedule ? { ...row.schedule, level: wordLevel(row.schedule) } : { level: 1 };
    if (!row.existingCardId && !keepSchedule && spread) timing.due = offsetDate(today, Math.floor(spreadIndex++ / spread));
    grouped.set(identity, {
      id: id(), kind: 'import', cardId, value: { ...row.value, ...timing },
      deckIds: new Set([...targetDeckIds, ...rowDeckIds]), fillMissing, preserveSchedule: keepSchedule,
    });
  }
  const operations = [...grouped.values()].map(op => ({ ...op, deckIds: [...op.deckIds] }));
  return { operations, offset: 0, receipts: [] };
}

export function nextVocabularyImportBatch(job) {
  const encoder = new TextEncoder();
  const batch = [];
  let size = 0;
  for (let i = job.offset; i < job.operations.length && batch.length < batchSize; i++) {
    const op = job.operations[i];
    const bytes = encoder.encode(JSON.stringify(op)).byteLength + 1;
    if (batch.length && size + bytes > batchBytes) break;
    batch.push(op);
    size += bytes;
  }
  return batch;
}

export function advanceVocabularyImportJob(job, receipts) {
  const batch = nextVocabularyImportBatch(job);
  const received = new Map(receipts.map(receipt => [receipt.id, receipt]));
  if (receipts.length !== batch.length || batch.some(op => {
    const status = received.get(op.id)?.status;
    return typeof status !== 'string' || status === 'queued';
  })) {
    throw new Error('Máy chủ chưa xác nhận đầy đủ lô nhập. Có thể gửi lại lô này.');
  }
  return { ...job, offset: job.offset + batch.length, receipts: [...job.receipts, ...batch.map(op => received.get(op.id))] };
}

function exportSelection(cards, decks, memberships, deckId) {
  const activeDecks = decks.filter(deck => !deck.deletedAt && (!deckId || deck.id === deckId));
  const deckIds = new Set(activeDecks.map(deck => deck.id));
  const deckLinks = memberships.filter(link => deckIds.has(link.deckId));
  const included = new Set(deckLinks.map(link => link.cardId));
  const activeCards = cards.filter(card => !card.deletedAt && (!deckId || included.has(card.id)));
  const cardIds = new Set(activeCards.map(card => card.id));
  return { cards: activeCards, decks: activeDecks, memberships: deckLinks.filter(link => cardIds.has(link.cardId)) };
}

const compare = (a, b) => Number(a > b) - Number(a < b);

export function exportVocabularyJson(cards, decks, memberships, { includeSchedule = false, deckId } = {}) {
  const selected = exportSelection(cards, decks, memberships, deckId);
  selected.cards.sort((a, b) => compare(a.id, b.id));
  selected.decks.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || compare(a.id, b.id));
  selected.memberships.sort((a, b) => compare(a.cardId, b.cardId) || compare(a.deckId, b.deckId));
  const data = {
    format, version: 1,
    cards: selected.cards.map(card => select(card, ['id', ...Object.keys(cardFields), 'family', 'prepositions'])),
    decks: selected.decks.map(deck => ({ id: deck.id, name: deck.name, kind: deck.kind ?? 'user', sortOrder: deck.sortOrder ?? 0 })),
    memberships: selected.memberships.map(link => ({ cardId: link.cardId, deckId: link.deckId })),
  };
  if (includeSchedule) data.schedules = selected.cards.map(card => ({ cardId: card.id, level: wordLevel(card),
    ...select(card, ['stage', 'due', 'lastReviewed']) }));
  return JSON.stringify(data, null, 2) + '\n';
}

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[\s\uFEFF]*[=+@-]/.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function exportVocabularyCsv(cards, decks, memberships, { deckId } = {}) {
  const selected = exportSelection(cards, decks, memberships, deckId);
  const names = new Map(selected.decks.map(deck => [deck.id, deck.name]));
  const links = new Map();
  for (const link of selected.memberships) {
    if (!links.has(link.cardId)) links.set(link.cardId, []);
    links.get(link.cardId).push(names.get(link.deckId));
  }
  const lines = selected.cards.flatMap(card => (links.get(card.id) ?? ['']).map(name => [card.word,
    card.partOfSpeech, card.note, card.context, name, card.family?.length ? JSON.stringify(card.family) : '',
    card.prepositions?.length ? JSON.stringify(card.prepositions) : ''].map(csvCell).join(',')));
  return '\uFEFF' + [columns.join(','), ...lines].join('\r\n') + '\r\n';
}

export async function loadVocabularyStarter({ deckId, fetchFile = fetch } = {}) {
  const response = await fetchFile(new URL('./data/builtin/vocabulary.json', import.meta.url));
  if (!response.ok) throw new Error('Chưa tải được bộ từ mẫu.');
  const parsed = parseVocabularyImport(await response.text());
  if (!deckId) return parsed;
  return { ...parsed, decks: parsed.decks.filter(deck => deck.id === deckId),
    rows: parsed.rows.filter(row => row.decks.some(deck => deck.id === deckId)) };
}
