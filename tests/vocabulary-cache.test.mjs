import assert from 'node:assert/strict';
import test from 'node:test';
import { createVocabularyCache } from '../dist/vocabulary-cache.js';

function indexedDBFixture({ blocked = false, abortWrites = false } = {}) {
  const values = new Map();
  const db = {
    close() {},
    createObjectStore() {},
    transaction() {
      let pending = 0;
      const transaction = {
        objectStore() {
          function request(key, value, remove = false) {
            const result = {};
            const storageKey = JSON.stringify(key);
            pending++;
            queueMicrotask(() => {
              if (value !== undefined && abortWrites) {
                transaction.error = new Error('QuotaExceededError');
                transaction.onabort();
                return;
              }
              if (value !== undefined) values.set(storageKey, structuredClone(value));
              if (remove) values.delete(storageKey);
              result.result = structuredClone(values.get(storageKey));
              result.onsuccess?.();
              if (--pending === 0) transaction.oncomplete();
            });
            return result;
          }
          return { get: key => request(key), put: (value, key) => request(key, value),
            delete: key => request(key, undefined, true) };
        },
      };
      return transaction;
    },
  };
  return {
    open(name, version) {
      assert.equal(name, 'dicta-vocabulary');
      assert.equal(version, 2);
      const request = { result: db };
      queueMicrotask(() => {
        if (blocked) request.onblocked();
        request.onsuccess();
      });
      return request;
    },
  };
}

test('IndexedDB cache separates accounts and prevents rollback from showing newer cards', async () => {
  const idb = indexedDBFixture();
  const cache = createVocabularyCache(idb);
  await cache.write('a', 'rows', [{ id: 'new' }]);
  await cache.write('a', 'rollback', [{ id: 'old' }]);
  const reopened = createVocabularyCache(idb);
  assert.deepEqual(await reopened.read('a', 'rows'), [{ id: 'new' }]);
  assert.deepEqual(await reopened.read('a', 'rollback'), [{ id: 'old' }]);
  assert.equal(await reopened.read('b', 'rows'), undefined);
});

test('a stale import tab cannot replace or clear the current account job', async () => {
  const cache = createVocabularyCache(indexedDBFixture());
  const first = { id: 'a', offset: 0 }, advanced = { ...first, offset: 200 };
  const owns = job => job?.id === first.id && job?.offset === first.offset;
  assert.equal(await cache.changeSnapshot('owner', 'job', stored => !stored, first), true);
  assert.equal(await cache.changeSnapshot('owner', 'job', stored => !stored, { id: 'other', offset: 0 }), false);
  assert.equal(await cache.changeSnapshot('owner', 'job', owns, advanced), true);
  assert.equal(await cache.changeSnapshot('owner', 'job', owns), false);
  assert.deepEqual(await cache.read('owner', 'job'), advanced);
});

test('blocked IndexedDB and quota errors are visible to the caller', async () => {
  await assert.rejects(createVocabularyCache(indexedDBFixture({ blocked: true })).read('a', 'rows'), /chặn/);
  const cache = createVocabularyCache(indexedDBFixture({ abortWrites: true }));
  await assert.rejects(cache.write('a', 'rows', []), /QuotaExceededError/);
  assert.equal(await cache.read('a', 'rows'), undefined);
});
