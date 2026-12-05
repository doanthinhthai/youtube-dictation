import assert from 'node:assert/strict';
import test from 'node:test';
import { validateVocabularySentence } from '../dist/vocabulary-sentence.js';

const codes = items => items.map(item => item.code);

test('local checking blocks empty, short, long and mostly non-Latin input', () => {
  for (const [sentence, expected] of [
    ['   ', 'empty'],
    ['I word.', 'short'],
    [`I use this word ${'a'.repeat(190)}.`, 'long'],
    ['これは 日本語 だけ の 文 です word.', 'latin'],
  ]) {
    const result = validateVocabularySentence(sentence, 'word');
    assert.equal(result.valid, false);
    assert(codes(result.errors).includes(expected));
    assert.deepEqual(result.warnings, []);
  }
});

test('capitalization, punctuation and missing irregular variants are soft warnings', () => {
  const result = validateVocabularySentence('we went away last winter', 'go');
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(codes(result.warnings), ['capital','punctuation','target']);
  assert.deepEqual(codes(validateVocabularySentence('She said “We use that word.”', 'word').warnings), []);
});

test('local matching recognizes regular inflections and exact token boundaries', () => {
  const uses = [
    ['walk', 'We walked across the street.'],
    ['work', 'She works in this building.'],
    ['watch', 'He watches those birds daily.'],
    ['use', 'She used this tool here.'],
    ['make', 'We are making a cake.'],
    ['try', 'She tries to finish early.'],
    ['try', 'We tried a different route.'],
    ['quick', 'They quickly found a solution.'],
    ['happy', 'She happily accepted the offer.'],
    ['simple', 'She simply closed the window.'],
    ['run', 'He is running very quickly.'],
    ['plan', 'We planned the trip yesterday.'],
    ['look for', 'He looked for the keys.'],
  ];
  for (const [word, sentence] of uses) {
    assert.deepEqual(codes(validateVocabularySentence(sentence, word).warnings), [], word);
  }
  assert.deepEqual(codes(validateVocabularySentence('We read a textbook daily.', 'book').warnings), ['target']);
});

test('Latin text with a quote or a few non-Latin words remains valid', () => {
  const response = validateVocabularySentence('“Ana uses this tool every day.” 東京', 'tool');
  assert.equal(response.valid, true);
  assert.deepEqual(response.errors, []);
  assert(!codes(response.warnings).includes('target'));
});
