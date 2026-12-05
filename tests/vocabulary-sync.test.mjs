import test from 'node:test';
import assert from 'node:assert/strict';
import { newDeckWords, vocabularyIdentity } from '../dist/vocabulary.js';

async function vocab() { return import('../dist/vocabulary-sync.js'); }
const word = { id: 'old', word: 'apply', note: 'Ứng tuyển', level: 1, contentVersion: 1, scheduleVersion: 1 };

test('vocabulary identity folds Unicode, case and spaces, while distinguishing senses and parts of speech', () => {
  const base = { word: ' ＡＰＰＬＹ ', note: '  ỨNG   TUYỂN ', partOfSpeech: 'Verb' };
  assert.equal(vocabularyIdentity(base),vocabularyIdentity({ word: 'apply', note: 'ứng tuyển', partOfSpeech: 'verb' }));
  assert.notEqual(vocabularyIdentity(base),vocabularyIdentity({ ...base, note: 'áp dụng' }));
  assert.notEqual(vocabularyIdentity(base),vocabularyIdentity({ ...base, partOfSpeech: 'noun' }));
  const entry = { word: 'apply', note: 'ứng tuyển', kind: 'word', partOfSpeech: 'verb' };
  const deck = { entries: [entry] };
  assert.deepEqual(newDeckWords(deck,[base],{ bySense: true }),[]);
  assert.deepEqual(newDeckWords(deck,[{ ...base, note: 'áp dụng' }],{ bySense: true }),[entry]);
});

function memory() {
  const data = new Map();
  return {
    get length() { return data.size; }, key: i => [...data.keys()][i] ?? null,
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

test('soft delete hides a card and undo restores the same id, metadata and level', async () => {
  const { vocabularyChanges, applyVocabulary, visibleVocabulary } = await vocab();
  const deleted = { ...word, deletedAt: '2026-12-04T12:00:00Z' };
  const [remove] = vocabularyChanges([word], [deleted]);
  assert.equal(remove.kind, 'delete');
  assert.equal(remove.version, 1);
  const tombstones = applyVocabulary([word], [remove]);
  assert.deepEqual(visibleVocabulary(tombstones), []);
  const [undo] = vocabularyChanges(tombstones, [word]);
  assert.equal(undo.kind, 'restore');
  assert.equal(undo.version, 2);
  assert.deepEqual(visibleVocabulary(applyVocabulary(tombstones, [undo])), [{ ...word, contentVersion: 3 }]);
});

for (const reviewFirst of [false, true]) {
  test('independent lanes preserve meaning and review in either order, review first ' + reviewFirst, async () => {
    const { vocabularyChanges, applyVocabulary } = await vocab();
    const [content] = vocabularyChanges([word], [{ ...word, note: 'Áp dụng' }]);
    const [schedule] = vocabularyChanges([word], [{ ...word, level: 2, due: '2026-12-07' }]);
    assert.equal(content.kind, 'content');
    assert.equal(schedule.kind, 'schedule');
    assert.equal(schedule.value.note, undefined);
    assert.equal(content.value.level, undefined);
    const [saved] = applyVocabulary([word], reviewFirst ? [schedule, content] : [content, schedule]);
    assert.equal(saved.note, 'Áp dụng');
    assert.equal(saved.level, 2);
  });
}

test('offline queue is per account and retains conflicts and their dependent drafts', async () => {
  const { createVocabularyQueue, vocabularyChanges, applyVocabulary } = await vocab();
  const storage = memory();
  const queue = createVocabularyQueue(storage);
  const initial = vocabularyChanges([word], [{ ...word, note: 'First edit' }]);
  queue.record('a', initial);
  const second = vocabularyChanges(applyVocabulary([word], initial), [{ ...word, note: 'Second edit' }]);
  queue.record('a', second);
  const reopened = createVocabularyQueue(storage);
  assert.deepEqual(reopened.pending('b'), []);
  assert.equal(reopened.pending('a')[1].dependsOn, initial[0].id);
  const result = await reopened.flush('a', async changes => changes.map(op => ({ id: op.id, status: 'conflict' })));
  assert.equal(result, false);
  assert.deepEqual(reopened.pending('a'), []);
  assert.deepEqual(reopened.rejected('a').map(op => op.value.note), ['First edit','Second edit']);
});

test('failure to persist a queue record publishes no optimistic operation', async () => {
  const { createVocabularyQueue, vocabularyChanges } = await vocab();
  const storage = memory();
  const queue = createVocabularyQueue(storage);
  storage.setItem = () => { throw new Error('quota'); };
  assert.throws(() => queue.record('a', vocabularyChanges([], [word])), /quota/);
  assert.deepEqual(queue.pending('a'), []);
});
