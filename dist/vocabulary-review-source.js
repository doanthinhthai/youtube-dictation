import { reviewPageSize, selectReviewCards } from './vocabulary-review.js';
import { canArrangeLetters } from './vocabulary-letters.js';

export function localReviewSnapshot(words, settings) {
  const selected = selectReviewCards(words, { ...settings, limit: 'all' });
  const playable = settings.method === 'letters' ? selected.cards.filter(card => canArrangeLetters(card.word)) : selected.cards;
  return {
    entries: playable.map(({ id, scheduleVersion }) => ({ id, scheduleVersion })),
    total: playable.length, skipped: selected.skipped, skippedWords: selected.total - playable.length,
  };
}

export function createSnapshotReviewSource(snapshot, readCards, { offline = false } = {}) {
  const entries = new Map(snapshot.entries.map(card => [card.id, card]));
  const ordered = [...entries.values()];
  const source = async ({ after, limit = reviewPageSize } = {}) => {
    const offset = after?.offset ?? 0;
    const end = offset + Math.min(reviewPageSize, limit);
    return { cards: ordered.slice(offset, end), total: ordered.length, skipped: snapshot.skipped, skippedWords: snapshot.skippedWords,
      next: end < ordered.length ? { offset: end } : null, offline };
  };
  source.snapshot = snapshot;
  source.resolve = async refs => {
    const ids = [...new Set(refs.map(ref => ref.id).filter(id => entries.has(id)))];
    const found = new Map();
    for (let offset = 0; offset < ids.length; offset += reviewPageSize) {
      const batch = ids.slice(offset, offset + reviewPageSize);
      for (const card of await readCards(batch)) found.set(card.id, card);
    }
    return ids.flatMap(id => {
      const card = found.get(id);
      return card && !card.deletedAt ? [{ ...card, expectedScheduleVersion: entries.get(id).scheduleVersion }] : [];
    });
  };
  return source;
}

export function createReviewSessionStore(cache) {
  const activeKey = 'review-active';
  const snapshotKey = id => 'review-snapshot:' + id;
  return {
    async read(owner) {
      const active = await cache.read(owner, activeKey);
      if (active?.version !== 1) return null;
      const snapshot = await cache.read(owner, snapshotKey(active.id));
      return snapshot ? { ...active, snapshot } : null;
    },
    async start(owner, id, snapshot, settings, state) {
      const previous = await cache.read(owner, activeKey);
      await cache.write(owner, snapshotKey(id), snapshot);
      const accepted = await cache.changeSnapshot(owner, activeKey, current => current?.id === previous?.id,
        { version: 1, id, settings, state });
      if (!accepted) {
        await cache.changeSnapshot(owner, snapshotKey(id), () => true);
        return false;
      }
      if (previous?.id && previous.id !== id) await cache.changeSnapshot(owner, snapshotKey(previous.id), () => true);
      return true;
    },
    save(owner, id, state) {
      return cache.changeSnapshot(owner, activeKey, active => active?.id === id,
        state === undefined ? undefined : { version: 1, id, settings: state.settings, state: state.run });
    },
    async finish(owner, id) {
      if (await cache.changeSnapshot(owner, activeKey, active => active?.id === id)) {
        await cache.changeSnapshot(owner, snapshotKey(id), () => true);
      }
    },
  };
}
