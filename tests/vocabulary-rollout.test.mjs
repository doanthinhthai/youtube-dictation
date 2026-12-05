import assert from 'node:assert/strict';
import test from 'node:test';

const account = '29290000-0000-4000-8000-000000000001';
const sourceChecksum = 'cc'.repeat(16);
const plan = { accountId: account, sourceChecksum, selections: { 1: 2 } };
const snapshot = {
  format: 'dicta-vocabulary', version: 1, accountId: account, sourceChecksum,
  legacyWords: [{ id: 'test-word', word: 'application' }], cards: [], decks: [], memberships: [], schedules: [],
};

function fakeDatabase({ changeSource = false, failDisk = false } = {}) {
  const actions = [];
  return {
    actions,
    async readReport(owner, selections) {
      actions.push(['preview', owner, selections]);
      return { accountId: owner, sourceChecksum, selections, planReady: true };
    },
    async readBackup() {
      actions.push(['read-backup']);
      return changeSource ? { ...snapshot, sourceChecksum: 'ff'.repeat(16) } : snapshot;
    },
    async writeFile(path, data) {
      actions.push(['write-backup', path, data]);
      if (failDisk) throw new Error('disk full');
    },
    async stage(owner, hash, selections) {
      actions.push(['stage', owner, hash, selections]);
      return { staged: true };
    },
  };
}

test('apply requires explicit confirmation for the selected account', async () => {
  const { submitMerge } = await import('../tools/vocab-rollout.mjs');
  const db = fakeDatabase();
  await assert.rejects(submitMerge({ account, plan, backupPath: 'backup.json', confirm: 'wrong' }, db), /xác nhận/i);
  assert.deepEqual(db.actions, []);
});

test('apply stages the chosen winner only after saving the source snapshot', async () => {
  const { submitMerge } = await import('../tools/vocab-rollout.mjs');
  const db = fakeDatabase();
  const result = await submitMerge({ account, plan, backupPath: 'backup.json', confirm: 'MERGE:' + account }, db);
  assert.equal(result.staged, true);
  assert.deepEqual(db.actions, [
    ['preview',account,{ 1: 2 }], ['read-backup'], ['write-backup','backup.json',snapshot],
    ['stage',account,sourceChecksum,{ 1: 2 }],
  ]);
});

test('disk error or changed source never stages a merge', async () => {
  const { submitMerge } = await import('../tools/vocab-rollout.mjs');
  for (const options of [{ failDisk: true }, { changeSource: true }]) {
    const db = fakeDatabase(options);
    await assert.rejects(submitMerge({ account, plan, backupPath: 'backup.json', confirm: 'MERGE:' + account }, db));
    assert.ok(!db.actions.some(([action]) => action === 'stage'));
  }
});

test('JSON backup rejects missing sections and another account', async () => {
  const { requireVocabularyBackup } = await import('../dist/vocabulary-backup.js');
  assert.equal(requireVocabularyBackup(snapshot,account),snapshot);
  assert.throws(() => requireVocabularyBackup({ ...snapshot, memberships: undefined },account));
  assert.throws(() => requireVocabularyBackup(snapshot,'other-account'));
});
