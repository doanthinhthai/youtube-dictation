import { wordDetails } from './vocabulary.js';

const editableFields = ['word', 'note', 'context', 'kind', 'partOfSpeech', 'family', 'prepositions'];

export function cardDetailEditorData(entry) {
  const sample = wordDetails({ word: entry.word });
  return {
    family: { rows: entry.family ?? [], suggestions: entry.family == null ? sample.family : [] },
    prepositions: { rows: entry.prepositions ?? [], suggestions: entry.prepositions == null ? sample.prepositions : [] },
  };
}

function sameValue(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left)) {
    return Array.isArray(right) && left.length === right.length && left.every((value, i) => sameValue(value, right[i]));
  }
  if (Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && sameValue(left[key], right[key]));
}

export function changedCardContent(baseline, draft) {
  return Object.fromEntries(editableFields
    .filter(key => Object.hasOwn(draft, key) && !sameValue(baseline[key], draft[key]))
    .map(key => [key, draft[key]]));
}

export function cardDeckIds(card) {
  return card.deckIds ?? (card.deckId ? [card.deckId] : []);
}

export function libraryCardEditFields(card, baseline, draft, deckIds) {
  const initialDecks = new Set(cardDeckIds(card));
  const nextDecks = new Set(deckIds);
  const membershipsChanged = nextDecks.size !== initialDecks.size || [...nextDecks].some(id => !initialDecks.has(id));
  const value = changedCardContent(baseline, draft);
  if (!membershipsChanged && !Object.keys(value).length) return null;
  const edit = { cardId: card.id, version: card.contentVersion, value };
  if (membershipsChanged) edit.deckIds = deckIds;
  return edit;
}
