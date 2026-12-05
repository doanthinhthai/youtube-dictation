import assert from 'node:assert/strict';
import test from 'node:test';
import { canArrangeLetters, createLetterRound } from '../dist/vocabulary-letters.js';
import { createLocalReviewSource, createReviewRun, reviewOptions } from '../dist/vocabulary-review.js';
import { localReviewSnapshot } from '../dist/vocabulary-review-source.js';

test('a shuffle that happens to preserve the original is changed when possible', () => {
  const round = createLetterRound('Guy', () => 0.99999);
  const shuffled = round.groups[0].tiles.map(tile => tile.letter).join('');
  assert.notEqual(shuffled.toLowerCase(), 'guy');
  assert.deepEqual([...shuffled.toLowerCase()].sort(), ['g','u','y']);
});

test('spaces and hyphens stay in position and each word has its own tiles', () => {
  const round = createLetterRound('look  for-check', () => 0.99999);
  assert.deepEqual(round.layout, [{ group: 0 }, { separator: '  ' }, { group: 1 }, { separator: '-' }, { group: 2 }]);
  assert.equal(round.count, 12);
  for (const [index, word] of ['look','for','check'].entries()) {
    const letters = round.groups[index].tiles.map(tile => tile.letter).join('');
    assert.notEqual(letters, word);
    assert.deepEqual([...letters].sort(), [...word].sort());
  }
  assert.equal(round.place(1, round.groups[1].tiles[0].id), false);
  for (const letter of 'LOOKFORCHECK') assert.equal(round.type(letter), true);
  assert.equal(round.complete(), true);
  assert.equal(round.correct(), true);
});

test('duplicate letters compare as text and can be placed in either tile order', () => {
  const round = createLetterRound('letter', () => 0.99999);
  const tiles = round.groups[0].tiles;
  for (const letter of 'letter') {
    const tile = tiles.findLast(item => item.letter === letter && !round.groups[0].slots.includes(item));
    assert.equal(round.place(0, tile.id), true);
  }
  assert.equal(round.correct(), true);
  assert.equal(round.backspace(), true);
  assert.equal(round.correct(), false);
  assert.equal(round.type('R'), true);
  assert.equal(round.correct(), true);
});

test('one-letter and identical-letter groups work without a different shuffle', () => {
  for (const word of ['a', 'aaa']) {
    const round = createLetterRound(word);
    assert.equal(round.groups[0].tiles.map(tile => tile.letter).join(''), word);
    for (const letter of word) assert.equal(round.type(letter), true);
    assert.equal(round.correct(), true);
  }
});

test('a hint corrects an earlier slot and stays available after a wrong attempt', () => {
  const round = createLetterRound('guy', () => 0.99999);
  assert.equal(round.type('u'), true);
  assert.equal(round.type('g'), true);
  assert.equal(round.hint(), true);
  assert.equal(round.groups[0].slots[0].letter, 'g');
  assert.equal(round.remove(0, 0), false);
  round.reset();
  assert.deepEqual(round.groups[0].slots.map(tile => tile?.letter ?? null), ['g', null, null]);
  assert.equal(round.type('u'), true);
  assert.equal(round.type('y'), true);
  assert.equal(round.correct(), true);
});

test('unsupported headwords are counted independently from missing meanings within the selected scope', () => {
  const cards = [
    { id: 'a', word: ' café ', note: 'cà phê', deckIds: ['work'] },
    { id: 'b', word: '3rd', note: 'thứ ba', deckIds: ['work'] },
    { id: 'c', word: 'skip?', note: '', deckIds: ['work'] },
    { id: 'd', word: 'later?', note: 'muộn', deckIds: ['work'], due: '2027-01-01' },
    { id: 'e', word: 'else?', note: 'khác', deckIds: ['another'] },
  ];
  for (const word of ['re:try', 'hello!', 'good\nbye', '-last', "don't", 'two_ends']) {
    assert.equal(canArrangeLetters(word), false);
    assert.equal(createLetterRound(word), null);
  }
  assert.equal(canArrangeLetters('cafe\u0301'), true);
  const snapshot = localReviewSnapshot(cards,
    { ...reviewOptions({ method: 'letters', deckId: 'work' }), today: '2026-12-05' });
  assert.deepEqual(snapshot.entries.map(entry => entry.id), ['a']);
  assert.equal(snapshot.skipped, 1);
  assert.equal(snapshot.skippedWords, 1);
  assert.equal(reviewOptions({ method: 'letters', sentenceStep: false }).sentenceStep, false);
  assert.equal(reviewOptions({ method: 'letters' }).sentenceStep, true);
});

test('letter review preserves retries, hints and revealed answers only in its summary', async () => {
  const cards = [
    { id: 'a', word: 'guy', note: 'chàng trai' },
    { id: 'b', word: 'letter', note: 'chữ cái' },
  ];
  const options = reviewOptions({ method: 'letters' });
  const run = createReviewRun(options, createLocalReviewSource(cards, options));
  assert.equal((await run.card()).id, 'a');
  run.rateCard(false, { errors: 2, usedHint: true, revealed: false });
  assert.equal((await run.card()).id, 'b');
  run.rateCard(false, { errors: 0, usedHint: false, revealed: true });
  assert.equal(await run.card(), null);
  assert.deepEqual(run.summary().letters, { errors: 2, hints: 1, revealed: 1 });
  assert.deepEqual(run.summary().missed.map(card => card.id), ['a','b']);
});
