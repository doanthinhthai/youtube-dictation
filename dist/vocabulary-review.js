import { dayKey } from './core.js';
import { wordKey } from './vocabulary.js';

export const reviewMethods = Object.freeze({
  level: 'Luyện theo level', flashcard: 'Lật thẻ', spelling: 'Gõ từ tiếng Anh', match: 'Ghép cặp',
  letters: 'Sắp xếp chữ cái',
});
export const reviewPageSize = 50;

export function reviewOptions(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const limit = source.limit === 'all' ? 'all' : [10, 20, 30].find(value => String(value) === String(source.limit)) ?? 10;
  return {
    deckId: typeof source.deckId === 'string' && source.deckId ? source.deckId : null,
    method: Object.hasOwn(reviewMethods, source.method) ? source.method : 'level',
    scope: source.scope === 'now' ? 'now' : 'due',
    limit,
    order: source.order === 'random' ? 'random' : 'due',
    direction: source.direction === 'vi-en' ? 'vi-en' : 'en-vi',
    sentenceStep: source.sentenceStep !== false,
  };
}

function shuffle(cards, random) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
}

function compareDue(a, b) {
  const left = a.due ?? '', right = b.due ?? '';
  return (left < right ? -1 : left > right ? 1 : 0) || String(a.id).localeCompare(String(b.id));
}

export function selectReviewCards(words, options, random = Math.random) {
  const { deckId, scope, order, limit } = reviewOptions(options);
  const today = options.today ?? dayKey();
  const seen = new Set(), cards = [];
  let skipped = 0;
  for (const card of words) {
    if (seen.has(card.id) || card.deletedAt || (deckId && !card.deckIds?.includes(deckId))) continue;
    if (scope === 'due' && card.due && card.due > today) continue;
    seen.add(card.id);
    if (!wordKey(card.note)) skipped++;
    else cards.push(card);
  }
  if (order === 'random') shuffle(cards, random);
  else cards.sort(compareDue);
  return { cards: limit === 'all' ? cards : cards.slice(0, limit), total: cards.length, skipped };
}

export function createLocalReviewSource(words, options, { offline = false, random } = {}) {
  const { cards, total, skipped } = selectReviewCards(words, { ...options, limit: 'all' }, random);
  return async ({ after = null, limit = reviewPageSize } = {}) => {
    const offset = after?.offset ?? 0;
    const end = offset + limit;
    return { cards: cards.slice(offset, end), total, skipped, offline, next: end < cards.length ? { offset: end } : null };
  };
}

// An augmenting path allows a word to change its match so another word can join the round.
export function matchRound(cards, desired = 5) {
  const options = new Map();
  for (const card of cards) {
    const word = wordKey(card.word), meaning = wordKey(card.note);
    if (!word || !meaning) continue;
    if (!options.has(word)) options.set(word, []);
    options.get(word).push({ card, meaning, word });
  }
  const matched = new Map();
  function assign(word, visited) {
    for (const pair of options.get(word)) {
      if (visited.has(pair.meaning)) continue;
      visited.add(pair.meaning);
      const used = matched.get(pair.meaning);
      if (!used || assign(used.word, visited)) {
        matched.set(pair.meaning, pair);
        return true;
      }
    }
    return false;
  }
  for (const word of options.keys()) {
    assign(word, new Set());
    if (matched.size >= desired) break;
  }
  return matched.size < 3 ? [] : [...matched.values()].map(pair => pair.card);
}

export async function saveReviewGrade(settings, card, grade, save, id = () => crypto.randomUUID()) {
  if (settings.method !== 'level' || settings.scope !== 'due' || !grade) return null;
  const { level, due, lastReviewed } = grade.word;
  return save({
    id: id(), kind: 'schedule', cardId: card.id, version: card.expectedScheduleVersion ?? card.scheduleVersion,
    value: { level, due, lastReviewed },
  }, grade.word);
}

export function createReviewRun(settings, readPage, { time = Date.now, continuation, checkpoint } = {}) {
  const maximum = settings.limit === 'all' ? Infinity : settings.limit;
  const started = time();
  const pending = [...(checkpoint?.pending ?? [])], retries = [...(checkpoint?.retries ?? [])];
  const ids = new Set(checkpoint?.ids), records = new Map(checkpoint?.records), attempts = new Map(checkpoint?.attempts);
  let after = checkpoint?.after ?? continuation?.after ?? null;
  let available = checkpoint?.available ?? continuation?.remaining ?? null;
  let done = checkpoint?.done ?? false, total = checkpoint?.total ?? (available === null ? null : Math.min(available, maximum));
  let skipped = checkpoint?.skipped ?? continuation?.skipped ?? 0, unmatched = checkpoint?.unmatched ?? 0;
  let skippedWords = checkpoint?.skippedWords ?? continuation?.skippedWords ?? 0;
  let offline = checkpoint?.offline ?? false, removed = checkpoint?.removed ?? 0, conflicts = checkpoint?.conflicts ?? 0;
  let activeLane, activeCard, activeRound = [], undo;

  async function resolve(refs) {
    if (!readPage.resolve) return refs;
    return readPage.resolve(refs);
  }

  async function fill(expected) {
    while (!done && pending.length < expected) {
      const room = maximum - ids.size;
      if (!room) { done = true; break; }
      const page = await readPage({ after, limit: Math.min(reviewPageSize, room) });
      if (total === null) {
        available = page.total ?? page.cards.length;
        total = Math.min(available, maximum);
        skipped = page.skipped ?? 0;
        skippedWords = page.skippedWords ?? 0;
      }
      offline ||= Boolean(page.offline);
      for (const card of page.cards) {
        if (ids.has(card.id) || ids.size >= maximum) continue;
        ids.add(card.id);
        pending.push(card);
      }
      after = page.next ?? null;
      done = !after || ids.size >= maximum;
      if (done) total = ids.size;
    }
  }

  function record(card, correct, letters) {
    const previous = records.get(card.id);
    const fallback = readPage.resolve ? { id: card.id, word: card.word, note: card.note } : card;
    records.set(card.id, { card: correct && !previous ? null : (previous?.card ?? fallback),
      correct: previous?.correct !== false && correct, ...(letters && { letters }) });
  }

  async function card() {
    while (true) {
      await fill(1);
      activeLane = pending.length ? pending : retries;
      if (!activeLane.length) { activeCard = null; return null; }
      const [found] = await resolve([activeLane[0]]);
      if (!found) {
        if (!records.has(activeLane.shift().id)) removed++;
      } else if (!wordKey(found.note)) {
        if (!records.has(activeLane.shift().id)) { skipped++; unmatched++; }
      } else {
        activeCard = found;
        return found;
      }
    }
  }

  function rateCard(correct, letters) {
    if (activeLane?.shift() && activeCard) record(activeCard, correct, letters);
  }

  function rateFlashcard(correct) {
    const next = activeLane?.shift();
    const current = activeCard;
    if (!next || !current) return;
    const attemptsBefore = attempts.get(current.id) ?? 0;
    const previous = records.get(current.id);
    const requeue = !correct && attemptsBefore < 2;
    undo = { card: next, queue: activeLane, previous, attemptsBefore, requeue };
    if (!correct) attempts.set(current.id, attemptsBefore + 1);
    if (requeue) retries.push(next);
    record(current, correct);
  }

  function undoFlashcard() {
    if (!undo) return false;
    const { card: current, queue, previous, attemptsBefore, requeue } = undo;
    if (requeue) {
      const index = retries.lastIndexOf(current);
      if (index >= 0) retries.splice(index, 1);
    }
    queue.unshift(current);
    if (previous) records.set(current.id, previous);
    else records.delete(current.id);
    attempts.set(current.id, attemptsBefore);
    activeLane = queue;
    undo = null;
    return true;
  }

  async function round() {
    if (activeRound.length) return activeRound;
    while (true) {
      await fill(7);
      if (pending.length < 3) {
        unmatched += pending.splice(0).length;
        return [];
      }
      const remaining = Math.max(pending.length, (total ?? 0) - records.size - unmatched - removed);
      const desired = remaining === 6 ? 3 : remaining === 7 ? 4 : Math.min(5, remaining);
      activeRound = matchRound(await loadRoundCandidates(), desired);
      if (activeRound.length) return activeRound;
      if (!done && pending.length <= reviewPageSize) {
        await fill(pending.length + 1);
        activeRound = matchRound(await loadRoundCandidates(), desired);
        if (activeRound.length) return activeRound;
      }
      // Keep the candidate window bounded even for a library with identical meanings.
      unmatched += pending.splice(0, Math.min(reviewPageSize, pending.length)).length;
    }
  }

  async function loadRoundCandidates() {
    const cards = await resolve(pending);
    const seen = new Set(cards.map(card => card.id));
    const eligible = new Set(cards.filter(card => wordKey(card.note)).map(card => card.id));
    for (let index = pending.length - 1; index >= 0; index--) {
      const id = pending[index].id;
      if (eligible.has(id)) continue;
      pending.splice(index, 1);
      if (seen.has(id)) { skipped++; unmatched++; }
      else removed++;
    }
    return cards.filter(card => eligible.has(card.id));
  }

  function rateRound(errors) {
    const chosen = new Set(activeRound.map(card => card.id));
    for (const card of activeRound) record(card, !(errors.get(card.id) > 0));
    for (let index = pending.length - 1; index >= 0; index--) {
      if (chosen.has(pending[index].id)) pending.splice(index, 1);
    }
    activeRound = [];
  }

  function summary() {
    const missed = [];
    const letters = { errors: 0, hints: 0, revealed: 0 };
    for (const entry of records.values()) {
      if (!entry.correct) missed.push(entry.card);
      if (entry.letters) {
        letters.errors += entry.letters.errors;
        letters.hints += Number(entry.letters.usedHint);
        letters.revealed += Number(entry.letters.revealed);
      }
    }
    const answered = records.size, correct = answered - missed.length;
    return { answered, correct, missed, accuracy: answered ? Math.round(correct * 100 / answered) : 0,
      duration: (checkpoint?.duration ?? 0) + Math.max(0, Math.floor((time() - started) / 1000)),
      total: total ?? 0, skipped, skippedWords, unmatched, removed, conflicts, offline, letters };
  }

  return {
    card, rateCard, rateFlashcard, undoFlashcard, canUndo: () => Boolean(undo), round, rateRound, summary,
    skipUnavailable() { if (activeLane?.shift()) unmatched++; },
    skipConflict() { if (activeLane?.shift()) conflicts++; },
    checkpoint: () => ({ after, available, total, done, skipped, skippedWords, unmatched, removed, conflicts, offline,
      pending: [...pending], retries: [...retries], ids: [...ids], records: [...records], attempts: [...attempts],
      duration: summary().duration }),
    continuation: () => after && available > ids.size ? { after, remaining: available - ids.size, skipped, skippedWords } : null,
  };
}
