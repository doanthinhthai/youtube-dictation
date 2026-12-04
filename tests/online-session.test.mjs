import test from 'node:test';
import assert from 'node:assert/strict';
import { createOnlineSession } from '../dist/online-session.js';

function storage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key: i => [...values.keys()][i] ?? null,
    setItem: (key, val) => values.set(key, val),
    getItem: key => values.get(key) ?? null,
    removeItem: key => values.delete(key),
  };
}

const sample = { id: 'sample', title: 'Sample' };
const guestWord = { id: 'guest-word', word: 'apply', note: 'ứng tuyển' };
const grade = { progress: { sample: { index: 0, answers: { 0: {
  text: 'hello', checkedText: 'hello', score: 100, checks: 1, gradedAt: 100,
} } } } };

function fixture(overrides = {}) {
  let account = 'a';
  const tabStorage = storage();
  const accountStorage = storage();
  const options = {
    tabStorage, accountStorage, getAccountId: () => account,
    readSamples: async () => [sample], readPrivateLessons: async () => [{ id: 'private' }],
    readRemoteState: async () => ({}),
    sendChanges: async changes => changes.map(change => change.id),
    ...overrides,
  };
  return { options, session: createOnlineSession(options), setAccount: next => { account = next; } };
}

test('failed private reads preserve access to samples and cached pending progress', async () => {
  const offline = () => Promise.reject(new Error('offline'));
  const f = fixture({ readPrivateLessons: offline, readRemoteState: offline, sendChanges: offline });
  assert.deepEqual(await f.session.loadOnlineSession(), { status: 'degraded', library: [sample], state: {} });
  f.session.setBaseline({});
  f.session.recordState(grade);
  assert.equal(await f.session.flushProgress(), false);
  const reopened = createOnlineSession(f.options);
  const data = await reopened.loadOnlineSession();
  assert.equal(data.state.progress.sample.answers['0'].score, 100);
  f.setAccount('b');
  assert.deepEqual((await createOnlineSession(f.options).loadOnlineSession()).state, {});
});

test('guest progress stays in one tab and importing retains it until cloud acknowledgement', async () => {
  let offline = true;
  const batches = [];
  const f = fixture({ sendChanges: async (changes, owner) => {
    assert.equal(owner, 'a');
    batches.push(changes.map(change => change.id));
    if (offline) throw new Error('offline');
    return changes.map(change => change.id);
  } });
  f.setAccount(null);
  await f.session.loadOnlineSession();
  f.session.setBaseline({});
  f.session.recordState(grade);
  assert.deepEqual((await createOnlineSession(f.options).loadOnlineSession()).state, grade);
  assert.deepEqual((await createOnlineSession({ ...f.options, tabStorage: storage() }).loadOnlineSession()).state, {});
  f.setAccount('a');
  const signedIn = createOnlineSession(f.options);
  assert.equal(await signedIn.importGuestProgress(), false);
  assert.equal(signedIn.hasGuestProgress(), true);
  offline = false;
  const reopened = createOnlineSession(f.options);
  assert.equal(await reopened.flushProgress(), true);
  assert.equal(reopened.hasGuestProgress(), false);
  assert.deepEqual(batches[0], batches[1]);
});

test('a previous account cannot acknowledge or send changes after the session switches', async () => {
  const sent = [];
  const f = fixture({ sendChanges: async (changes, owner) => {
    sent.push(owner);
    return changes.map(change => change.id);
  } });
  f.session.setBaseline({});
  f.session.recordState(grade);
  f.setAccount('b');
  assert.equal(await f.session.flushProgress(), false);
  assert.deepEqual(sent, []);
  f.setAccount('a');
  assert.equal(await f.session.flushProgress(), true);
  assert.deepEqual(sent, ['a']);
});

test('acknowledging a guest import cannot erase guest practice started after sign-out', async () => {
  let online = false;
  const f = fixture({ sendChanges: async changes => {
    if (!online) throw new Error('offline');
    return changes.map(change => change.id);
  } });
  f.setAccount(null);
  const firstGuest = createOnlineSession(f.options);
  firstGuest.recordState(grade);
  f.setAccount('a');
  assert.equal(await createOnlineSession(f.options).importGuestProgress(), false);
  f.setAccount(null);
  const newGuest = createOnlineSession(f.options);
  const later = { progress: { later: { index: 0, answers: { 0: {
    text: 'later', checkedText: 'later', score: 100, checks: 1, gradedAt: 200,
  } } } } };
  newGuest.recordState(later);
  f.setAccount('a');
  online = true;
  assert.equal(await createOnlineSession(f.options).flushProgress(), true);
  f.setAccount(null);
  assert.deepEqual((await createOnlineSession(f.options).loadOnlineSession()).state, later);
});

for (const [label, draft] of [['only words', { words: [guestWord] }], ['words and progress', { ...grade, words: [guestWord] }]]) {
  test('guest import offers and retains ' + label + ' until every operation is acknowledged', async () => {
    let acknowledge = false;
    const sent = new Map();
    const f = fixture({ sendChanges: async changes => {
      for (const change of changes) sent.set(change.id, change);
      return changes.filter(change => acknowledge || change.kind === 'word').map(change => change.id);
    } });
    f.options.tabStorage.setItem('dicta:online:guest', JSON.stringify(draft));
    assert.equal(f.session.shouldOfferGuestImport(), true);
    if (draft.progress) {
      assert.equal(await f.session.importGuestProgress(), false);
      assert.deepEqual(JSON.parse(f.options.tabStorage.getItem('dicta:online:guest')), draft);
    }
    acknowledge = true;
    assert.equal(await createOnlineSession(f.options).importGuestProgress(), true);
    assert.equal(await createOnlineSession(f.options).importGuestProgress(), false);
    assert.equal(f.options.tabStorage.getItem('dicta:online:guest'), null);
    assert.deepEqual([...sent.values()].filter(item => item.kind === 'word').map(item => item.value), [guestWord]);
  });
}

test('a cloud read failure without a vocabulary cache exposes a retryable error', async () => {
  const f = fixture({ readRemoteState: async () => { throw new Error('offline'); } });
  await f.session.loadOnlineSession();
  assert.equal(f.session.vocabularyStatus(), 'error');
  f.session.setBaseline({});
  f.session.recordState(grade);
  const reopened = createOnlineSession(f.options);
  await reopened.loadOnlineSession();
  assert.equal(reopened.vocabularyStatus(), 'error');
});

test('a guest save blocked by storage reports failure even while the in-memory draft exists', () => {
  const f = fixture();
  f.setAccount(null);
  const guest = createOnlineSession(f.options);
  f.options.tabStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.throws(() => guest.recordState({ words: [guestWord] }));
  assert.equal(guest.saveStatus(), 'failed');
});

test('a failed row read can be retried without showing the frozen JSON words', async () => {
  let available = false;
  const f = fixture({
    readRemoteState: async () => ({ mode: 'rows', state: {} }),
    readVocabulary: async () => {
      if (!available) throw new Error('unavailable');
      return [guestWord];
    },
  });
  await f.session.loadOnlineSession();
  assert.equal(f.session.vocabularyStatus(),'error');
  available = true;
  assert.deepEqual((await f.session.loadOnlineSession()).state.words,[guestWord]);
  assert.equal(f.session.vocabularyStatus(),'ready');
});

test('cutover sends preexisting listening changes while preserving unsent legacy word drafts for recovery', async () => {
  let migrated = false;
  const sent = [];
  const f = fixture({
    readRemoteState: async () => migrated ? { mode: 'rows', state: {} } : {},
    readVocabulary: async () => [{ ...guestWord, note: 'Latest cloud version', contentVersion: 1, scheduleVersion: 1 }],
    sendVocabulary: async () => { throw new Error('No new vocabulary operations should be sent'); },
    sendChanges: async changes => { sent.push(...changes); return changes.map(change => change.id); },
  });
  const old = await f.session.loadOnlineSession();
  f.session.setBaseline(old.state);
  f.session.recordState({ ...grade, words: [guestWord] });
  migrated = true;
  const next = createOnlineSession(f.options);
  const data = await next.loadOnlineSession();
  assert.equal(data.state.words[0].note, 'Latest cloud version');
  assert.equal(data.state.progress.sample.answers['0'].score, 100);
  assert.equal(await next.flushProgress(), true);
  assert(sent.some(change => change.kind === 'grade'));
  assert(sent.every(change => change.kind !== 'word'));
  assert.equal(next.rejectedVocabulary()[0].value.note, guestWord.note);
});

test('normalized guest writes reuse client card IDs and retain both parts on a partial server failure', async () => {
  const listening = new Map();
  const cards = new Map();
  let online = false;
  const f = fixture({
    readRemoteState: async () => ({ mode: 'rows', state: {} }),
    readVocabulary: async () => [],
    sendChanges: async changes => {
      for (const change of changes) listening.set(change.id,change);
      return changes.map(change => change.id);
    },
    sendVocabulary: async changes => {
      if (!online) throw new Error('network');
      return changes.map(op => {
        const status = cards.has(op.cardId) ? 'existing' : 'saved';
        cards.set(op.cardId, op.value);
        return { id: op.id, status };
      });
    },
  });
  const draft = { ...grade, words: [guestWord], days: { '2026-12-04': { seconds: 30 } } };
  f.options.tabStorage.setItem('dicta:online:guest',JSON.stringify(draft));
  await f.session.loadOnlineSession();
  assert.equal(await f.session.importGuestProgress(),false);
  assert.equal(f.session.saveStatus(),'pending');
  assert.deepEqual(JSON.parse(f.options.tabStorage.getItem('dicta:online:guest')),draft);
  online = true;
  assert.equal(await f.session.importGuestProgress(),true);
  assert.equal(f.session.saveStatus(),'synced');
  assert.equal(await f.session.importGuestProgress(),false);
  assert.equal(listening.size,4);
  assert.equal([...listening.values()].find(change => change.kind === 'day').value.seconds,30);
  assert.deepEqual([...cards.entries()], [[guestWord.id,guestWord]]);
});
