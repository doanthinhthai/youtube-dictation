import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryAccess } from '../dist/vocabulary-library.js';

test('an acknowledged deletion cannot reappear in cached pages', async () => {
  let rows = [{ id: 'deleted', word: 'remove' }, { id: 'active', word: 'keep' }];
  const library = createLibraryAccess({
    getOwner: () => 'owner',
    rpc: async () => { throw new Error('offline'); },
    cache: {
      readCards: async () => rows,
      invalidateCards: async (owner, ids) => {
        assert.equal(owner, 'owner');
        rows = rows.filter(card => !ids.has(card.id));
      },
    },
    pendingOperations: () => [],
    onCacheFailure() { assert.fail('Unexpected cache failure'); },
  });
  await library.acknowledge('owner', [{ id: 'op', cardId: 'deleted', kind: 'delete' }],
    [{ id: 'op', status: 'saved' }]);
  assert.deepEqual((await library.readPage()).cards.map(card => card.id), ['active']);
});

test('library detection does not populate another account cache after an account switch', async () => {
  let owner = 'a', respond;
  const library = createLibraryAccess({
    getOwner: () => owner,
    rpc: () => new Promise(resolve => { respond = resolve; }),
    cache: { write() { assert.fail('The switched account must not write a context'); } },
    pendingOperations: () => [],
    onCacheFailure() { assert.fail('Unexpected cache failure'); },
  });
  const check = library.detect('a');
  owner = 'b';
  respond({ decks: [{ id: 'private' }] });
  assert.equal(await check, false);
});
