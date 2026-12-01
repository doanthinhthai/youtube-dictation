import assert from 'node:assert/strict';
import test from 'node:test';
import { newDeckWords, reviewQueue, spellingMatches, toeicDecks } from '../dist/vocabulary.js';

test('legacy cards remain due and writing practice needs a meaning', () => {
  const words = [
    { id: 'first', word: 'agenda', note: 'Chương trình họp' },
    { id: 'future', word: 'venue', note: 'Địa điểm', due: '2026-12-02' },
    { id: 'missing', word: 'minutes', note: '  ', due: '2026-12-01' },
  ];
  assert.deepEqual(reviewQueue(words, 'flashcard', '2026-12-01'), ['first', 'missing']);
  assert.deepEqual(reviewQueue(words, 'spelling', '2026-12-01'), ['first']);
});

test('word spelling accepts case, punctuation, and spacing but preserves word order', () => {
  assert.equal(spellingMatches('follow up on', 'FOLLOW   UP on.'), true);
  assert.equal(spellingMatches('follow up on', 'follow on up'), false);
  assert.equal(spellingMatches('follow up on', ''), false);
});

test('adding a deck skips already saved terms while keeping meaning and context', () => {
  const deck = toeicDecks.find(deck => deck.id === 'office');
  const existing = [{ word: ' MEET   A DEADLINE ', note: 'Personal note' }];
  const added = newDeckWords(deck, existing);
  assert.equal(added.length, 4);
  assert.ok(added.every(entry => entry.note && entry.context && entry.topic === 'Văn phòng'));
  assert.deepEqual(newDeckWords(deck, [...existing, ...added]), []);
});
