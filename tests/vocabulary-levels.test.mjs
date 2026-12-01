import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeLevelReview, levelPrompts, parseWordDetails, reviewQueue, toeicDecks, wordDetails, wordLevel } from '../dist/vocabulary.js';
import { diffProgress } from '../dist/progress-sync.js';

const apply = {
  id: 'card-1', word: 'apply', note: 'Ứng tuyển',
  family: [{word:'application', part:'noun', note:'Đơn ứng tuyển'}],
  prepositions: [{prompt:'I want to apply ___ the position.', answer:'for'}],
};
const date = new Date(2026, 11, 30, 12);
const correct = ['Apply.', 'APPLICATION', 'For'];

test('the word advances only after correct answers in every group', () => {
  assert.deepEqual(levelPrompts(apply).map(prompt => prompt.group), ['word', 'family', 'preposition']);
  for (let i = 0; i < correct.length; i++) {
    const wrong = correct.map((answer, n) => i === n ? '' : answer);
    const outcome = gradeLevelReview({ ...apply, level:2 }, wrong, date);
    assert.equal(outcome.passed, false);
    assert.equal(outcome.word.level, 2);
    assert.equal(outcome.word.due, '2026-12-30');
  }
});

test('all five levels use the required gaps, including the maximum level', () => {
  const expected = [[2,'2027-01-02'],[3,'2027-01-06'],[4,'2027-01-13'],[5,'2027-01-29'],[5,'2027-01-29']];
  expected.forEach(([next, due], index) => {
    const result = gradeLevelReview({ ...apply, level:index+1 }, correct, date);
    assert.equal(result.passed, true);
    assert.equal(result.word.level, next);
    assert.equal(result.word.due, due);
  });
});

test('custom cards without both practice groups remain available for quick review', () => {
  const legacy = { id:'legacy', word:'review', note:'Ôn lại', stage:3 };
  assert.equal(wordLevel(legacy), 3);
  assert.equal(gradeLevelReview(legacy, ['review'], date), null);
  assert.deepEqual(reviewQueue([legacy, apply], 'level', '2026-12-30'), ['card-1']);
  assert.deepEqual(reviewQueue([legacy, apply], 'flashcard', '2026-12-30'), ['legacy','card-1']);
});

test('starter vocabulary includes independent checks for every stored pattern', () => {
  const starter = toeicDecks.flatMap(deck => deck.entries).find(entry => entry.word === 'apply');
  const questions = levelPrompts(starter);
  assert.ok(questions.some(question => question.answer === 'application'));
  assert.ok(questions.some(question => question.answer === 'for'));
  assert.ok(questions.some(question => question.answer === 'to'));
});


test('separate form rows skip unused parts and store more than one noun', () => {
  const result = parseWordDetails([
    {part:'verb', word:'', note:''},
    {part:'noun', word:' application ', note:'Đơn ứng tuyển'},
    {part:'noun', word:'applicant', note:'Ứng viên'},
  ], [{phrase:'apply for a position', meaning:'Ứng tuyển vào một vị trí'}], {headword:'apply'});
  assert.deepEqual(result.family.map(item => [item.part,item.word]), [['noun','application'],['noun','applicant']]);
  assert.deepEqual(result.prepositions, [{
    phrase:'apply for a position', meaning:'Ứng tuyển vào một vị trí', prompt:'apply ___ a position', answer:'for',
  }]);
  assert.equal(levelPrompts({...apply, ...result}).at(-1).meaning, 'Ứng tuyển vào một vị trí');
});

test('a short phrase supplies its preposition and does not require a manually typed blank', () => {
  const result = parseWordDetails([], [{phrase:'apply to', meaning:'Nộp đơn vào'}], {headword:'apply'});
  assert.deepEqual(result.prepositions[0], {phrase:'apply to', meaning:'Nộp đơn vào', prompt:'apply ___', answer:'to'});
  assert.throws(() => parseWordDetails([{part:'', word:'application', note:'Đơn ứng tuyển'}], []), /từ loại/);
  assert.throws(() => parseWordDetails([], [{phrase:'apply', meaning:'Ứng tuyển'}]), /giới từ/);
});

test('editing an old entry without a Vietnamese pattern meaning preserves its original quiz', () => {
  const previous = [{ prompt:'I want to apply ___ the role.', answer:'for' }];
  const result = parseWordDetails([], [
    {phrase:'I want to apply for the role.', meaning:'', sourceIndex:'0'},
  ], {headword:'apply', previousPrepositions:previous});
  assert.deepEqual(result.prepositions, previous);
});

test('already saved starter patterns inherit the short phrase and meaning', () => {
  const details = wordDetails(apply);
  assert.equal(details.prepositions[0].phrase,'apply for');
  assert.ok(details.prepositions[0].meaning);
  assert.equal(details.prepositions[0].prompt, 'I want to apply ___ the position.');
});

test('passing a level is included in the existing word sync payload', () => {
  const { word } = gradeLevelReview(apply, correct, date);
  const [change] = diffProgress({ words:[apply] }, { words:[word] });
  assert.equal(change.kind, 'word');
  assert.equal(change.value.level, 2);
  assert.equal(change.value.prepositions[0].answer, 'for');
});

test('a phrase can reuse the preposition already in its headword', () => {
  const result = parseWordDetails([], [
    {phrase:'take care of children', meaning:'Chăm sóc trẻ em'},
  ], {headword:'take care of'});
  assert.equal(result.prepositions[0].prompt, 'take care ___ children');
  assert.equal(result.prepositions[0].answer, 'of');
});
