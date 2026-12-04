import { dayKey } from './core.js';
import { vocabularyIdentity, wordKey, wordLevel } from './vocabulary.js';
import { applyVocabulary, visibleVocabulary } from './vocabulary-sync.js';

const pageSize = 50;
const accepted = new Set(['saved', 'existing', 'queued']);
const foldSearch = value => wordKey(value).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

export function cachedVocabularyPage(words, { query = '', deckId, level, due = 'all', missing = 'all', after, today = dayKey() } = {}) {
  const terms = foldSearch(query).split(' ').filter(Boolean);
  const cards = visibleVocabulary(words).filter(card => {
    if (deckId && !card.deckIds?.includes(deckId)) return false;
    if (level && wordLevel(card) !== Number(level)) return false;
    const isDue = !card.due || card.due <= today;
    if ((due === 'due' && !isDue) || (due === 'future' && isDue)) return false;
    const gaps = [];
    if (!String(card.note ?? '').trim()) gaps.push('meaning');
    if (!card.family?.length) gaps.push('family');
    if (!card.prepositions?.length) gaps.push('prepositions');
    if (missing !== 'all' && !gaps.includes(missing) && !(missing === 'any' && gaps.length)) return false;
    const text = foldSearch([card.word, card.note].filter(Boolean).join(' '));
    return terms.every(term => text.includes(term));
  }).sort((a, b) => a.id === b.id ? 0 : a.id < b.id ? -1 : 1);
  const remaining = after ? cards.filter(card => card.id > after) : cards;
  const page = remaining.slice(0, pageSize);
  return { cards: page, total: cards.length, next: remaining.length > pageSize ? page.at(-1).id : null, offline: true };
}

export function libraryFromBackup(backup) {
  const schedules = new Map(backup.schedules.map(schedule => [schedule.card_id, schedule]));
  const deckIds = new Map();
  const decks = backup.decks.filter(deck => !deck.deleted_at).map(deck => ({
    id: deck.id, name: deck.name, kind: deck.kind, sortOrder: deck.sort_order,
  }));
  const activeDecks = new Set(decks.map(deck => deck.id));
  const memberships = backup.memberships.filter(link => activeDecks.has(link.deck_id))
    .map(link => ({ cardId: link.card_id, deckId: link.deck_id }));
  for (const { cardId, deckId } of memberships) {
    if (!deckIds.has(cardId)) deckIds.set(cardId, []);
    deckIds.get(cardId).push(deckId);
  }
  const cards = backup.cards.filter(card => !card.deleted_at).map(card => {
    const schedule = schedules.get(card.id);
    return {
      id: card.id, word: card.headword, note: card.meaning, context: card.example, kind: card.kind,
      partOfSpeech: card.part_of_speech, lessonId: card.lesson_id, source: card.source, topic: card.topic,
      family: card.family, prepositions: card.prepositions, deckIds: deckIds.get(card.id) ?? [],
      level: schedule?.level, stage: schedule?.legacy_stage, due: schedule?.due, lastReviewed: schedule?.last_reviewed,
      contentVersion: card.version, scheduleVersion: schedule?.version,
    };
  });
  return { cards, decks, memberships };
}

function cachedDecks(context, cards, operations, today) {
  const decks = new Map(context.decks.map(deck => [deck.id, { ...deck }]));
  for (const op of operations) {
    const current = decks.get(op.deckId);
    if (op.kind === 'deck-create') {
      decks.set(op.deckId, { id: op.deckId, kind: 'user', version: 1, ...op.value });
    } else if (op.kind === 'deck-delete') {
      if (current) current.deleted = true;
    } else if (op.kind === 'deck-restore' && current) {
      delete current.deleted;
    } else if (op.kind === 'deck-edit' && current) {
      Object.assign(current, op.value);
    }
  }
  const active = [...decks.values()].filter(deck => !deck.deleted);
  for (const deck of active) {
    deck.levels = [0,0,0,0,0];
    deck.cardCount = 0;
    deck.dueCount = 0;
  }
  let dueCount = 0;
  const visible = visibleVocabulary(cards);
  for (const card of visible) {
    const due = !card.due || card.due <= today;
    if (due) dueCount++;
    for (const id of card.deckIds ?? []) {
      const deck = decks.get(id);
      if (!deck || deck.deleted) continue;
      deck.cardCount++;
      deck.levels[wordLevel(card) - 1]++;
      if (due) deck.dueCount++;
    }
  }
  return { decks: active, cardCount: visible.length, dueCount, offline: true };
}

export function createLibraryAccess({ getOwner, rpc, cache, pendingOperations, onCacheFailure }) {
  let initialContext;
  const revisions = new Map();

  async function readCached(kind, owner = getOwner()) {
    try { return await cache.read(owner, kind); }
    catch { onCacheFailure(); return undefined; }
  }

  function remember(promise) {
    void promise.catch(onCacheFailure);
  }

  async function knownCards(owner) {
    try {
      const recent = await cache.readCards(owner);
      return applyVocabulary(recent, pendingOperations(owner));
    } catch {
      onCacheFailure();
      return applyVocabulary([], pendingOperations(owner));
    }
  }

  async function readContext() {
    const owner = getOwner();
    const revision = revisions.get(owner);
    try {
      const context = initialContext?.owner === owner ? initialContext.data
        : await rpc('dicta_vocab_library_context', { p_today: dayKey() });
      initialContext = undefined;
      if (owner !== getOwner()) throw new Error('Phiên đăng nhập vừa thay đổi.');
      if (revision === revisions.get(owner)) remember(cache.write(owner, 'library-context', context));
      return context;
    } catch (error) {
      if (owner !== getOwner()) throw error;
      const context = await readCached('library-context');
      if (!context) throw error;
      return cachedDecks(context, await knownCards(owner), pendingOperations(owner), dayKey());
    }
  }

  return {
    async detect(owner) {
      if (getOwner() !== owner) return false;
      try {
        const data = await rpc('dicta_vocab_library_context', { p_today: dayKey() });
        if (getOwner() !== owner) return false;
        initialContext = { owner, data };
        remember(cache.write(owner, 'library-context', data));
        return true;
      } catch (error) {
        if (error.code === 'PGRST202') return false;
        // A previously used library can still open its offline shelf.
        return getOwner() === owner && Boolean(await readCached('library-context', owner));
      }
    },
    readContext,
    async readPage({ query, deckId, level, due, missing, after, signal } = {}) {
      const owner = getOwner();
      const revision = revisions.get(owner);
      try {
        const result = await rpc('dicta_vocab_library_page', {
          p_query: query ?? '', p_deck: deckId ?? null, p_level: Number(level) || null, p_due: due ?? 'all',
          p_missing: missing ?? 'all', p_after: after ?? null, p_today: dayKey(),
        }, { signal });
        if (owner !== getOwner()) throw new Error('Phiên đăng nhập vừa thay đổi.');
        if (revision === revisions.get(owner)) remember(cache.saveCards(owner, result.cards));
        return result;
      } catch (error) {
        if (signal?.aborted || owner !== getOwner()) throw error;
        const cards = await knownCards(owner);
        if (!cards.length && !await readCached('library-context')) throw error;
        return cachedVocabularyPage(cards, { query, deckId, level, due, missing, after });
      }
    },
    async readCard(id) {
      const owner = getOwner();
      const revision = revisions.get(owner);
      try {
        const card = await rpc('dicta_vocab_library_card', { p_card_id: id });
        if (owner !== getOwner()) throw new Error('Phiên đăng nhập vừa thay đổi.');
        if (revision === revisions.get(owner)) {
          remember(cache.saveCards(owner, card ? [card] : [{ id, deletedAt: new Date().toISOString() }]));
        }
        return card;
      } catch (error) {
        if (owner !== getOwner()) throw error;
        return visibleVocabulary(await knownCards(owner)).find(card => card.id === id);
      }
    },
    async findDuplicates(drafts) {
      const owner = getOwner();
      try {
        return await rpc('dicta_vocab_library_duplicates', { p_cards: drafts });
      } catch (error) {
        if (owner !== getOwner() || error.code || error.status) throw error;
        const cards = visibleVocabulary(await knownCards(owner));
        const identities = new Map();
        const headwords = new Map();
        for (const card of cards) {
          identities.set(vocabularyIdentity(card), card.id);
          const head = wordKey(card.word);
          if (!headwords.has(head)) headwords.set(head, []);
          headwords.get(head).push(card.id);
        }
        const matches = drafts.map(draft => {
          const value = draft.value ?? draft;
          const excluded = draft.cardId ?? draft.id;
          const exact = identities.get(vocabularyIdentity(value));
          return {
            duplicateId: exact !== excluded ? exact ?? null : null,
            similarId: headwords.get(wordKey(value.word))?.find(id => id !== excluded) ?? null,
          };
        });
        return Object.assign(matches, { offline: true });
      }
    },
    async acknowledge(owner, operations, receipts) {
      const received = new Map(receipts.map(receipt => [receipt.id, receipt]));
      const saved = operations.filter(op => {
        const status = received.get(op.id)?.status;
        return status === 'saved' || status === 'existing';
      });
      if (!saved.length) return;
      revisions.set(owner, (revisions.get(owner) ?? 0) + 1);
      initialContext = undefined;
      const ids = new Set(), decks = new Set();
      for (const op of saved) {
        if (op.cardId) ids.add(received.get(op.id).cardId ?? op.cardId);
        if (op.kind === 'deck-delete') decks.add(op.deckId);
      }
      const all = saved.some(op => op.kind === 'deck-restore');
      if (ids.size || decks.size || all) {
        try { await cache.invalidateCards(owner, ids, decks, all); }
        catch { onCacheFailure(); }
      }
      const deckOps = saved.filter(op => op.kind.startsWith('deck-'));
      if (deckOps.length) {
        const context = await readCached('library-context', owner);
        if (context) {
          remember(cache.write(owner, 'library-context', cachedDecks(context, [], deckOps, dayKey())));
        }
      }
    },
    offlineCards: () => knownCards(getOwner()),
    readJob: () => cache.read(getOwner(), 'library-import'),
    changeJob: (owner, previous, next) => cache.changeSnapshot(owner, 'library-import',
      stored => previous ? stored?.id === previous.id && stored.offset === previous.offset : stored == null, next),
  };
}

export function savedLibraryOperation(row) {
  return accepted.has(row?.status);
}
