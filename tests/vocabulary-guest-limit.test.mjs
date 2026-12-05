import assert from 'node:assert/strict';
import test from 'node:test';
import { assertGuestVocabularyLimit, guestVocabularyCardLimit } from '../dist/vocabulary.js';

const cards = Array.from({ length: 150 }, (_, i) => ({ id: String(i), word: `word ${i}` }));
const extra = { id: 'new', word: 'new card' };

test('guest saves enforce the same ceiling for manual and bulk writes', () => {
  assert.equal(guestVocabularyCardLimit, 150);
  assert.doesNotThrow(() => assertGuestVocabularyLimit([], cards));
  assert.throws(() => assertGuestVocabularyLimit(cards, [...cards, extra]), /150.*đăng nhập/i);
  assert.throws(() => assertGuestVocabularyLimit([], [...cards, extra]), /150.*đăng nhập/i);
});

test('guests at the limit can edit and remove existing cards', () => {
  const old = [...cards, extra];
  assert.doesNotThrow(() => assertGuestVocabularyLimit(old, [{ ...cards[0], note: 'mới' }, ...old.slice(1)]));
  assert.doesNotThrow(() => assertGuestVocabularyLimit(old, [{ ...cards[0], deletedAt: '2026-12-04' }, ...old.slice(1)]));
  assert.throws(() => assertGuestVocabularyLimit(old, [...old, { id: 'over', word: 'another' }]), /150/i);
});

test('byte budget uses stored text and allows reducing an over-limit guest draft', () => {
  const oversized = [{ id: 'big', word: 'word', note: 'ắ'.repeat(400_000) }];
  assert.throws(() => assertGuestVocabularyLimit([], oversized), /gần đầy/i);
  assert.doesNotThrow(() => assertGuestVocabularyLimit(oversized, [{ ...oversized[0], note: 'ắ'.repeat(390_000) }]));
  assert.doesNotThrow(() => assertGuestVocabularyLimit(oversized, [{ ...oversized[0], deletedAt: '2026-12-04' }]));
});
