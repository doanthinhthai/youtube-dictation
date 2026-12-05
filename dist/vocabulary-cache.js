const databaseName = 'dicta-vocabulary';
const schemaVersion = 2;
const snapshotStore = 'snapshots';
const cardStore = 'browse-cards';

export function createVocabularyCache(indexedDB) {
  let opening;

  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        if (!indexedDB) {
          reject(new Error('Bộ nhớ IndexedDB không khả dụng.'));
          return;
        }
        const request = indexedDB.open(databaseName, schemaVersion);
        let blocked = false;
        request.onblocked = () => {
          blocked = true;
          reject(new Error('Một tab khác đang chặn mở bộ nhớ từ vựng.'));
        };
        request.onerror = () => reject(request.error);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains(snapshotStore)) database.createObjectStore(snapshotStore);
          if (!database.objectStoreNames.contains(cardStore)) {
            database.createObjectStore(cardStore, { keyPath: ['owner', 'id'] }).createIndex('owner', 'owner');
          }
        };
        request.onsuccess = () => {
          const database = request.result;
          if (blocked) {
            database.close();
            return;
          }
          database.onversionchange = () => {
            database.close();
            opening = undefined;
          };
          database.onclose = () => { opening = undefined; };
          resolve(database);
        };
      }).catch(error => {
        opening = undefined;
        throw error;
      });
    }
    return opening;
  }

  async function transact(mode, operation, name = snapshotStore) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(name, mode);
      const request = operation(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onabort = () => reject(transaction.error || request?.error || new Error('Không lưu được bộ nhớ từ vựng.'));
    });
  }

  return {
    async read(owner, mode) {
      const snapshot = await transact('readonly', store => store.get([owner, mode]));
      return snapshot?.words;
    },
    async write(owner, mode, data) {
      await transact('readwrite', store => store.put({ words: data }, [owner, mode]));
    },
    async changeSnapshot(owner, mode, accept, next) {
      return transact('readwrite', store => {
        const key = [owner, mode];
        const result = { result: false };
        const read = store.get(key);
        read.onsuccess = () => {
          if (!accept(read.result?.words)) return;
          if (next === undefined) store.delete(key);
          else store.put({ words: next }, key);
          result.result = true;
        };
        return result;
      });
    },
    async readCards(owner) {
      const cards = await transact('readonly', store => store.index('owner').getAll(owner), cardStore);
      return cards.map(({ card }) => card);
    },
    async saveCards(owner, cards) {
      await transact('readwrite', store => {
        for (const card of cards) store.put({ owner, id: card.id, card });
      }, cardStore);
    },
    async invalidateCards(owner, ids, deckIds, all) {
      await transact('readwrite', store => {
        for (const id of ids) store.delete([owner, id]);
        if (!all && !deckIds.size) return;
        const cursor = store.index('owner').openCursor(owner);
        cursor.onsuccess = () => {
          const entry = cursor.result;
          if (!entry) return;
          if (all || entry.value.card.deckIds?.some(id => deckIds.has(id))) entry.delete();
          entry.continue();
        };
      }, cardStore);
    },
  };
}
