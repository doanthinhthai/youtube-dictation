const contentFields = ['word','note','context','kind','partOfSpeech','source','lessonId','topic','family','prepositions'];
const scheduleFields = ['level','stage','due','lastReviewed'];
const select = (word, fields) => Object.fromEntries(fields.filter(field => Object.hasOwn(word, field)).map(field => [field, word[field]]));
const equalFields = (old, next, fields) => fields.every(field => JSON.stringify(old[field]) === JSON.stringify(next[field]));
const lane = kind => kind === 'schedule' ? 'schedule' : 'content';

export const visibleVocabulary = words => words.filter(word => !word.deletedAt);
export const setDeleted = (word, deleted, date = new Date()) => {
  const next = { ...word };
  if (deleted) next.deletedAt = date.toISOString();
  else delete next.deletedAt;
  return next;
};

export function vocabularyChanges(before, after, { id = () => crypto.randomUUID(), now = Date.now } = {}) {
  const old = new Map(before.map(word => [word.id, word]));
  const operations = [];
  const add = (kind, word, version, value) => operations.push({
    id: id(), at: now(), kind, cardId: word.id, version, value,
  });
  for (const word of after) {
    const previous = old.get(word.id);
    old.delete(word.id);
    if (!previous) {
      if (!word.deletedAt) add('create', word, undefined, select(word, [...contentFields, ...scheduleFields]));
      continue;
    }
    if (Boolean(previous.deletedAt) !== Boolean(word.deletedAt)) {
      add(word.deletedAt ? 'delete' : 'restore', word, previous.contentVersion, word.deletedAt);
      continue;
    }
    if (word.deletedAt) continue;
    if (!equalFields(previous, word, contentFields)) add('content', word, previous.contentVersion, select(word, contentFields));
    if (!equalFields(previous, word, scheduleFields)) add('schedule', word, previous.scheduleVersion, select(word, scheduleFields));
  }
  for (const word of old.values()) if (!word.deletedAt) add('delete', word, word.contentVersion, new Date(now()).toISOString());
  return operations;
}

export function applyVocabulary(words, operations) {
  const byId = new Map(words.map(word => [word.id, word]));
  const refused = new Set();
  for (const op of operations) {
    if (refused.has(op.dependsOn)) { refused.add(op.id); continue; }
    const word = byId.get(op.cardId);
    if (['create','import'].includes(op.kind)) {
      if (!word) byId.set(op.cardId, { ...op.value, id: op.cardId, contentVersion: 1, scheduleVersion: 1 });
      continue;
    }
    if (op.kind === 'link' || op.kind === 'unlink') continue;
    const versionKey = lane(op.kind) === 'schedule' ? 'scheduleVersion' : 'contentVersion';
    if (word?.[versionKey] !== op.version || !word) {
      refused.add(op.id);
      continue;
    }
    const next = { ...word, ...(['content','schedule'].includes(op.kind) ? op.value : {}), [versionKey]: op.version + 1 };
    if (op.kind === 'delete') next.deletedAt = op.value;
    if (op.kind === 'restore') delete next.deletedAt;
    byId.set(op.cardId, next);
  }
  return [...byId.values()];
}

export function createVocabularyQueue(storage, slot = crypto.randomUUID()) {
  let sequence = 0;
  const prefix = account => 'dicta:vocab:queue:' + encodeURIComponent(account) + ':';
  function records(account) {
    const all = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix(account))) continue;
      try {
        const data = JSON.parse(storage.getItem(key));
        if (Array.isArray(data?.ops)) all.push({ key, ...data });
      } catch { /* Keep the record on disk for recovery. */ }
    }
    return all.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
  }
  const pending = account => records(account).flatMap(record => record.ops).filter(op => !op.failure);
  const rejected = account => records(account).flatMap(record => record.ops).filter(op => op.failure);
  function record(account, operations) {
    if (!operations.length) return [];
    const known = pending(account);
    const previous = new Map(known.map(op => [JSON.stringify([op.cardId,lane(op.kind)]), op]));
    const creates = new Map(known.filter(op => op.kind === 'create').map(op => [op.cardId,op]));
    const ops = operations.map(op => {
      const key = JSON.stringify([op.cardId,lane(op.kind)]);
      const prior = previous.get(key) ?? creates.get(op.cardId);
      const next = prior && op.kind !== 'create' && (op.version === prior.version + 1 || prior.kind === 'create')
        ? { ...op, dependsOn: prior.id } : op;
      previous.set(key,next);
      if (next.kind === 'create') creates.set(next.cardId,next);
      return next;
    });
    const at = Math.max(Date.now(), (records(account).at(-1)?.at ?? 0) + 1);
    const key = prefix(account) + slot + ':' + String(++sequence).padStart(10,'0') + ':' + ops[0].id;
    storage.setItem(key, JSON.stringify({ at, ops }));
    return ops;
  }
  async function flush(account, send, onSaved = () => {}) {
    const operations = pending(account);
    let offset = 0;
    let success = true;
    const encoder = new TextEncoder();
    while (offset < operations.length) {
      const batch = [];
      let size = 0;
      while (offset < operations.length && batch.length < 25) {
        const operation = operations[offset];
        const bytes = encoder.encode(JSON.stringify(operation)).byteLength;
        if (batch.length && size + bytes > 800000) break;
        batch.push(operation);
        size += bytes;
        offset++;
      }
      const receipts = new Map((await send(batch)).map(receipt => [receipt.id,receipt.status]));
      const saved = batch.filter(op => receipts.get(op.id) === 'saved');
      if (saved.length) onSaved(saved);
      for (const record of records(account)) {
        if (!record.ops.some(op => receipts.has(op.id) && !op.failure)) continue;
        const next = [];
        for (const operation of record.ops) {
          const status = receipts.get(operation.id);
          if (operation.failure || !status) next.push(operation);
          else if (status !== 'saved' && status !== 'existing') {
            success = false;
            next.push({ ...operation, failure: status });
          }
        }
        if (next.length) storage.setItem(record.key, JSON.stringify({ at: record.at, ops: next }));
        else storage.removeItem(record.key);
      }
      if (batch.some(op => !receipts.has(op.id))) return false;
    }
    return success;
  }
  return { pending, rejected, record, flush };
}
