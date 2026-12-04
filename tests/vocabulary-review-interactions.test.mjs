import assert from 'node:assert/strict';
import test from 'node:test';
import { matchColumns, swipeGrade } from '../dist/vocabulary-review-interactions.js';

test('a deliberate slow swipe grades at one quarter of the card width', () => {
  assert.equal(swipeGrade({ dx: 80, dy: 8, width: 320, elapsed: 700 }), true);
  assert.equal(swipeGrade({ dx: -80, dy: 8, width: 320, elapsed: 700 }), false);
  assert.equal(swipeGrade({ dx: 79, dy: 8, width: 320, elapsed: 700 }), null);
});

test('a quick swipe can grade before reaching a quarter of the card', () => {
  assert.equal(swipeGrade({ dx: -48, dy: 10, width: 400, elapsed: 56 }), false);
  assert.equal(swipeGrade({ dx: 12, dy: 1, width: 400, elapsed: 8 }), null);
});

test('vertical movement and an unmeasured card produce no grade', () => {
  assert.equal(swipeGrade({ dx: 90, dy: -92, width: 320, elapsed: 50 }), null);
  assert.equal(swipeGrade({ dx: -95, dy: -95, width: 320, elapsed: 50 }), null);
  assert.equal(swipeGrade({ dx: 90, dy: 0, width: 0, elapsed: 50 }), null);
});

test('the pair columns each shuffle all cards without changing the source order', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const draws = [0.8, 0, 0, 0.8];
  const [first, second] = matchColumns(cards, () => draws.shift());
  assert.deepEqual(first.map(card => card.id), ['b', 'a', 'c']);
  assert.deepEqual(second.map(card => card.id), ['c', 'b', 'a']);
  assert.deepEqual(cards.map(card => card.id), ['a', 'b', 'c']);
});
