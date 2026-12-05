import assert from 'node:assert/strict';
import test from 'node:test';
import { createReviewRun, reviewOptions, saveReviewGrade } from '../dist/vocabulary-review.js';
import { createReviewSessionStore, createSnapshotReviewSource } from '../dist/vocabulary-review-source.js';

test('captured IDs keep their initial order while content updates, new cards stay out and deletions count once', async () => {
  const live = new Map([
    ['edited', { id: 'edited', word: 'edit', note: 'nghĩa cũ', scheduleVersion: 2 }],
    ['deleted', { id: 'deleted', word: 'drop', note: 'xóa', scheduleVersion: 4 }],
    ['kept', { id: 'kept', word: 'keep', note: 'giữ', scheduleVersion: 1 }],
  ]);
  const snapshot = { entries: [...live.values()].map(({ id, scheduleVersion }) => ({ id, scheduleVersion })), skipped: 0 };
  const calls = [];
  const source = createSnapshotReviewSource(snapshot, async ids => {
    calls.push(ids);
    return ids.map(id => live.get(id)).filter(Boolean);
  });
  const settings = reviewOptions({ method: 'spelling', limit: 'all' });
  const run = createReviewRun(settings, source);
  live.set('edited', { ...live.get('edited'), note: 'nghĩa mới' });
  assert.equal((await run.card()).note, 'nghĩa mới');
  run.rateCard(true);
  const resumed = createReviewRun(settings, source, { checkpoint: JSON.parse(JSON.stringify(run.checkpoint())) });
  live.delete('deleted');
  live.set('new', { id: 'new', word: 'new', note: 'mới' });
  assert.equal((await resumed.card()).id, 'kept');
  resumed.rateCard(true);
  assert.equal(await resumed.card(), null);
  assert.equal(resumed.summary().removed, 1);
  assert.equal(resumed.summary().answered, 2);
  assert.deepEqual(calls, [['edited'], ['deleted'], ['kept']]);
});

test('the captured schedule version remains the write precondition after another device grades', async () => {
  const snapshot = { entries: [{ id: 'same', scheduleVersion: 3 }] };
  const latest = { id: 'same', word: 'share', note: 'chia sẻ', level: 4, due: '2026-12-20', scheduleVersion: 4 };
  const source = createSnapshotReviewSource(snapshot, async () => [latest]);
  const settings = reviewOptions({ method: 'level', limit: 'all' });
  const run = createReviewRun(settings, source);
  const card = await run.card();
  assert.equal(card.scheduleVersion, 4);
  const grade = { word: { level: 5, due: '2027-01-01', lastReviewed: '2026-12-04' } };
  const response = await saveReviewGrade(settings, card, grade, async op => {
    assert.equal(op.version, 3);
    if (op.version !== latest.scheduleVersion) return 'conflict';
    Object.assign(latest, op.value);
    return 'saved';
  });
  assert.equal(response, 'conflict');
  run.skipConflict();
  assert.equal(await run.card(), null);
  assert.equal(run.summary().answered, 0);
  assert.equal(run.summary().conflicts, 1);
  assert.equal(latest.due, '2026-12-20');
});

test('saved review checkpoints stay with their owner and an older tab cannot replace new progress', async () => {
  const rows = new Map();
  const key = (owner, slot) => JSON.stringify([owner, slot]);
  const cache = {
    async read(owner, slot) { return rows.get(key(owner, slot)); },
    async write(owner, slot, value) { rows.set(key(owner, slot), value); },
    async changeSnapshot(owner, slot, accept, value) {
      const path = key(owner, slot);
      if (!accept(rows.get(path))) return false;
      if (value === undefined) rows.delete(path);
      else rows.set(path, value);
      return true;
    },
  };
  const store = createReviewSessionStore(cache);
  const snapshot = { entries: [{ id: 'private', scheduleVersion: 1 }], skipped: 0 };
  const settings = reviewOptions({ method: 'flashcard' });
  await store.start('a', 'first', snapshot, settings, { pending: [] });
  assert.equal(await store.read('b'), null);
  assert.deepEqual((await store.read('a')).snapshot, snapshot);
  await store.start('a', 'second', snapshot, settings, { pending: [{ id: 'private' }] });
  assert.equal(await store.save('a', 'first', { settings, run: { pending: [] } }), false);
  assert.equal((await store.read('a')).id, 'second');
  await store.finish('a', 'second');
  assert.equal(await store.read('a'), null);
});
