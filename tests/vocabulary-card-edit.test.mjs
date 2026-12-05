import assert from 'node:assert/strict';
import test from 'node:test';
import { cardDetailEditorData, changedCardContent, libraryCardEditFields } from '../dist/vocabulary-card-edit.js';
import { wordDetails } from '../dist/vocabulary.js';

test('note-only edits keep sample details available for review without saving them', () => {
  const card = { id: 'card', contentVersion: 3, word: ' ＡＰＰＬＹ ', note: 'Nộp', prepositions: null, deckIds: ['a', 'b'] };
  const view = cardDetailEditorData(card);
  assert.deepEqual(view.family.rows, []);
  assert.deepEqual(view.prepositions.rows, []);
  assert.deepEqual(view.family.suggestions.map(row => row.word), ['application', 'applicant']);
  assert.deepEqual(view.prepositions.suggestions.map(row => row.answer), ['for', 'to']);

  const baseline = { ...card, word: 'ＡＰＰＬＹ', kind: 'word', partOfSpeech: '', context: '' };
  const draft = { word: 'ＡＰＰＬＹ', kind: 'word', partOfSpeech: '', context: '', note: 'Ứng tuyển' };
  const edit = libraryCardEditFields(card, baseline, draft, ['b', 'a']);
  assert.deepEqual(edit, { cardId: 'card', version: 3, value: { note: 'Ứng tuyển' } });
  const saved = { ...card, ...edit.value };
  assert.equal(Object.hasOwn(saved, 'family'), false);
  assert.equal(saved.prepositions, null);
  assert.deepEqual(wordDetails(saved), wordDetails(card));
});

test('stored empty groups suppress suggestions and explicitly clearing a missing group saves an empty array', () => {
  const card = { word: 'apply', family: [], prepositions: null };
  const view = cardDetailEditorData(card);
  assert.deepEqual(view.family, { rows: [], suggestions: [] });
  assert.equal(wordDetails(card).family.length, 0);
  const edit = changedCardContent(card, { family: [], prepositions: [] });
  assert.deepEqual(edit, { prepositions: [] });
  assert.equal(wordDetails({ ...card, ...edit }).prepositions.length, 0);
});

test('accepting sample rows persists that group alone', () => {
  const card = { word: 'approve' };
  const { family } = cardDetailEditorData(card);
  assert.deepEqual(changedCardContent(card, { family: family.suggestions }), {
    family: [{ word: 'approval', part: 'noun', note: 'Sự phê duyệt' }],
  });
});

test('the editor uses saved preposition fields without sample enrichment', () => {
  const row = { prompt: 'I want to apply ___ the position.', answer: 'for' };
  const card = { word: 'apply', note: 'Nộp', prepositions: [row] };
  const { prepositions } = cardDetailEditorData(card);
  assert.deepEqual(prepositions, { rows: [row], suggestions: [] });
  assert.equal(wordDetails(card).prepositions[0].phrase, 'apply for');
  const patch = changedCardContent(card, { note: 'Ứng tuyển', prepositions: [{ answer: 'for', prompt: row.prompt }] });
  assert.deepEqual(patch, { note: 'Ứng tuyển' });
  assert.deepEqual({ ...card, ...patch }.prepositions, [row]);
});

test('a no-op has no edit fields and deck-only edits carry only the new memberships', () => {
  const card = { id: 'card', contentVersion: 5, word: 'apply', deckIds: ['a'] };
  assert.equal(libraryCardEditFields(card, card, { word: 'apply' }, ['a']), null);
  assert.deepEqual(libraryCardEditFields(card, card, {}, []), {
    cardId: 'card', version: 5, value: {}, deckIds: [],
  });
});
