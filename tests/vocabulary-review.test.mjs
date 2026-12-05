import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeLevelReview, levelPrompts, wordDetails, wordKey } from '../dist/vocabulary.js';
import { toeicDetails } from '../dist/vocabulary-details.js';
import { createVocabularyQueue } from '../dist/vocabulary-sync.js';
import {
  createLocalReviewSource, createReviewRun, matchRound, reviewOptions, saveReviewGrade, selectReviewCards,
} from '../dist/vocabulary-review.js';

const today = '2026-12-04';
const cards = [
  { id: 'a', word: 'consolidate', note: 'Hợp nhất', due: '2026-12-03', deckIds: ['one', 'two'], level: 1, scheduleVersion: 4 },
  { id: 'b', word: 'report', note: 'Báo cáo', due: today, deckIds: ['one'] },
  { id: 'c', word: 'forecast', note: 'Dự báo', due: '2026-12-06', deckIds: ['two'] },
  { id: 'd', word: 'discuss', note: '', due: today, deckIds: ['one'] },
];

test('chooses unique due cards by deck, reports missing meanings, and respects order and limit', () => {
  const many = Array.from({ length: 22 }, (_, index) => ({
    id: `card-${String(index).padStart(2, '0')}`, word: `term ${index}`, note: `nghĩa ${index}`,
    due: today, deckIds: ['one', 'two'],
  }));
  const words = [cards[1], cards[0], cards[0], cards[2], cards[3], ...many];
  const due = selectReviewCards(words, { ...reviewOptions({ deckId: 'one', limit: 10 }), today });
  assert.deepEqual(due.cards.slice(0, 2).map(card => card.id), ['a', 'b']);
  assert.equal(due.cards.length, 10);
  assert.equal(due.skipped, 1);
  const now = selectReviewCards(words, { ...reviewOptions({ deckId: 'two', scope: 'now', limit: 'all', order: 'random' }), today },
    () => 0);
  assert.equal(now.cards.length, 24);
  assert(now.cards.some(card => card.id === 'c'));
  assert.equal(now.cards.filter(card => card.id === 'a').length, 1);
  assert.notDeepEqual(now.cards.map(card => card.id), ['a', 'c', ...many.map(card => card.id)]);
});

test('partial level review uses the main word and every available section', () => {
  assert.equal(toeicDetails.has(wordKey(cards[0].word)), false);
  const entry = { ...cards[0], family: [{ word: 'consolidation', note: 'sự hợp nhất', part: 'noun' }] };
  assert.deepEqual(levelPrompts(entry, { partial: true }).map(prompt => prompt.group), ['word', 'family']);
  const now = new Date(2026, 11, 4, 12);
  assert.equal(gradeLevelReview(entry, ['consolidate', 'consolidation'], now, { partial: true }).word.level, 2);
  const wrong = gradeLevelReview(entry, ['consolidate', 'wrong'], now, { partial: true });
  assert.equal(wrong.word.level, 1);
  assert.equal(wrong.word.due, today);
});

test('a new review on the next date updates the due count without widening the open session', async () => {
  const dayBefore = '2026-12-05';
  const dayAfter = '2026-12-06';
  const options = { ...reviewOptions({ deckId: 'two', scope: 'due' }), today: dayBefore };
  const open = createLocalReviewSource(cards, options);
  const reopened = createLocalReviewSource(cards, { ...options, today: dayAfter });
  const before = await open();
  const after = await reopened();
  assert.equal(before.total, 1);
  assert.equal(after.total, 2);
  assert.deepEqual(after.cards.map(card => card.id), ['a', 'c']);
  assert.deepEqual(await open(), before);
});

test('starter word details stay in memory for any origin, including migrated starter cards', () => {
  const manual = { id: 'manual', word: '  ＡＰＰＬＹ  ', note: 'áp dụng', partOfSpeech: 'verb' };
  const imported = { ...manual, id: 'csv', source: 'csv', family: null, prepositions: null };
  const migrated = { ...manual, id: 'migrated-toeic', source: 'toeic', contentVersion: 9, scheduleVersion: 4 };
  const sample = toeicDetails.get('apply');
  for (const entry of [manual, imported, migrated]) {
    const before = structuredClone(entry);
    assert.deepEqual(wordDetails(entry), { family: sample.family, prepositions: sample.prepositions });
    assert.deepEqual(new Set(levelPrompts(entry, { partial: true }).map(prompt => prompt.group)),
      new Set(['word', 'family', 'preposition']));
    assert.deepEqual(entry, before);
  }
  const deliberate = { ...migrated, family: [], prepositions: [] };
  assert.deepEqual(wordDetails(deliberate), { family: [], prepositions: [] });
  assert.deepEqual(levelPrompts(deliberate, { partial: true }).map(prompt => prompt.group), ['word']);
  const userDetails = { ...migrated, family: [{ word: 'applicable', part: 'adjective', note: 'có thể áp dụng' }],
    prepositions: [{ ...sample.prepositions[0], meaning: 'nghĩa tôi lưu' }] };
  assert.deepEqual(wordDetails(userDetails), { family: userDetails.family, prepositions: userDetails.prepositions });
});

test('only level plus due writes a schedule to the real operation queue', async () => {
  const boxes = new Map();
  const storage = {
    get length() { return boxes.size; }, key: index => [...boxes.keys()][index],
    getItem: key => boxes.get(key), setItem: (key, value) => boxes.set(key, value),
  };
  const queue = createVocabularyQueue(storage, 'review');
  const now = new Date(2026, 11, 4, 12);
  const grade = gradeLevelReview(cards[0], ['consolidate'], now, { partial: true });
  for (const method of ['level','flashcard','spelling','match','letters']) {
    for (const scope of ['due','now']) {
      const owner = `${method}-${scope}`;
      await saveReviewGrade({ method, scope }, cards[0], grade, async op => queue.record(owner, [op]));
      const pending = queue.pending(owner);
      if (method === 'level' && scope === 'due') {
        assert.equal(pending.length, 1);
        assert.deepEqual(pending[0].value, { level: 2, due: '2026-12-07', lastReviewed: today });
        assert.equal(pending[0].kind, 'schedule');
        assert.equal(pending[0].version, 4);
        assert(!Object.hasOwn(pending[0].value, 'family') && !Object.hasOwn(pending[0].value, 'prepositions'));
      } else assert.deepEqual(pending, [], owner);
    }
  }
});

test('match rounds have three to five cards with no normalized word or meaning repeated', () => {
  const choices = [
    { id: 'x1', word: ' A ', note: 'Một' }, { id: 'x2', word: 'a', note: 'Hai' },
    { id: 'y', word: 'b', note: '  MỘT ' }, { id: 'z', word: 'c', note: 'Ba' },
    { id: 'w', word: 'd', note: 'Bốn' }, { id: 'v', word: 'e', note: 'Năm' },
  ];
  assert.equal(matchRound(choices, 5).length, 5);
  assert.equal(matchRound(choices.slice(0, 4), 3).length, 3);
  assert.deepEqual(matchRound(choices.slice(0, 3), 3), []);
});

test('flashcards retry at the tail twice, support undo, and summarize each card once', async () => {
  const options = reviewOptions({ method: 'flashcard', limit: 'all' });
  const source = createLocalReviewSource(cards, { ...options, today });
  const run = createReviewRun(options, source, { time: () => 1000 });
  assert.equal((await run.card()).id, 'a');
  run.rateFlashcard(false);
  assert.equal((await run.card()).id, 'b');
  assert.equal(run.undoFlashcard(), true);
  assert.equal((await run.card()).id, 'a');
  run.rateFlashcard(false);
  assert.equal((await run.card()).id, 'b');
  run.rateFlashcard(true);
  for (let i = 0; i < 2; i++) {
    assert.equal((await run.card()).id, 'a');
    run.rateFlashcard(false);
  }
  assert.equal(await run.card(), null);
  assert.deepEqual(run.summary().missed.map(card => card.id), ['a']);
  assert.equal(run.summary().correct, 1);
  assert.equal(run.summary().answered, 2);
  assert.equal(run.summary().skipped, 1);
});

test('all mode loads only the current bounded batch and pairs a final six as two rounds of three', async () => {
  const words = Array.from({ length: 60 }, (_, index) => ({
    id: `x-${String(index).padStart(2,'0')}`, word: `term ${index}`, note: `nghĩa ${index}`,
  }));
  const options = reviewOptions({ method: 'flashcard', limit: 'all' });
  const local = createLocalReviewSource(words, { ...options, today });
  const requests = [];
  const run = createReviewRun(options, args => { requests.push(args); return local(args); });
  assert.equal((await run.card()).id, words[0].id);
  assert.equal(requests.length, 1);
  assert(requests[0].limit <= 50);
  const matching = { ...options, method: 'match' };
  const six = createReviewRun(matching, createLocalReviewSource(words.slice(0,6), { ...matching, today }));
  assert.equal((await six.round()).length, 3);
  six.rateRound(new Map());
  assert.equal((await six.round()).length, 3);
});
