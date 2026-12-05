const lettersOnly = /^\p{L}+(?:[ -]+\p{L}+)*$/u;
const singleLetter = /^\p{L}$/u;
const key = value => value.normalize('NFC').toLowerCase();

export function canArrangeLetters(word) {
  return typeof word === 'string' && lettersOnly.test(word.normalize('NFC').trim());
}

function shuffledTiles(letters, group, random) {
  const original = letters.map((letter, index) => ({ id: `${group}-${index}`, letter }));
  const tiles = [...original];
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  if (tiles.every((tile, i) => key(tile.letter) === key(original[i].letter))) {
    const other = tiles.findIndex(tile => key(tile.letter) !== key(tiles[0].letter));
    if (other > 0) [tiles[0], tiles[other]] = [tiles[other], tiles[0]];
  }
  return tiles;
}

export function createLetterRound(word, random = Math.random) {
  if (!canArrangeLetters(word)) return null;
  const parts = word.normalize('NFC').trim().match(/\p{L}+|[ -]+/gu);
  const groups = [], layout = [];
  for (const part of parts) {
    if (!singleLetter.test([...part][0])) {
      layout.push({ separator: part });
      continue;
    }
    const letters = [...part];
    const group = groups.length;
    groups.push({ letters, tiles: shuffledTiles(letters, group, random), slots: Array(letters.length).fill(null), hints: new Set() });
    layout.push({ group });
  }

  function openSlot() {
    for (const [group, state] of groups.entries()) {
      const index = state.slots.indexOf(null);
      if (index >= 0) return { group, index };
    }
    return null;
  }

  function place(group, id) {
    const slot = openSlot();
    if (slot?.group !== group) return false;
    const state = groups[group];
    const tile = state.tiles.find(choice => choice.id === id);
    if (!tile || state.slots.includes(tile)) return false;
    state.slots[slot.index] = tile;
    return true;
  }

  function type(letter) {
    if (!singleLetter.test(letter)) return false;
    const slot = openSlot();
    if (!slot) return false;
    const state = groups[slot.group];
    const tile = state.tiles.find(choice => key(choice.letter) === key(letter) && !state.slots.includes(choice));
    return Boolean(tile && place(slot.group, tile.id));
  }

  function remove(group, index) {
    const state = groups[group];
    if (!state?.slots[index] || state.hints.has(index)) return false;
    state.slots[index] = null;
    return true;
  }

  function backspace() {
    for (let group = groups.length - 1; group >= 0; group--) {
      for (let index = groups[group].slots.length - 1; index >= 0; index--) {
        if (remove(group, index)) return true;
      }
    }
    return false;
  }

  function hint() {
    for (const state of groups) {
      const index = state.slots.findIndex((tile, i) => !tile || key(tile.letter) !== key(state.letters[i]));
      if (index < 0) continue;
      const wanted = key(state.letters[index]);
      const tile = state.tiles.find(choice => key(choice.letter) === wanted && !state.slots.includes(choice))
        ?? state.slots.find((choice, i) => choice && !state.hints.has(i) && key(choice.letter) === wanted);
      const previous = state.slots.indexOf(tile);
      if (previous >= 0) state.slots[previous] = state.slots[index];
      state.slots[index] = tile;
      state.hints.add(index);
      return true;
    }
    return false;
  }

  function reset() {
    for (const state of groups) state.slots.forEach((_, i) => { if (!state.hints.has(i)) state.slots[i] = null; });
  }

  const count = groups.reduce((sum, state) => sum + state.letters.length, 0);
  return { groups, layout, count, openSlot, place, type, remove, backspace, hint, reset,
    complete: () => !openSlot(),
    correct: () => groups.every(state => state.slots.every((tile, i) => tile && key(tile.letter) === key(state.letters[i]))),
  };
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function button(label, onClick, className = 'vlib-button') {
  const node = el('button', { type: 'button', class: className }, label);
  node.addEventListener('click', onClick);
  return node;
}

export function letterExercise(card, { onFinish }) {
  const round = createLetterRound(card.word);
  const root = el('section', { class: 'vr-letters', tabindex: -1, 'aria-label': 'Sắp xếp chữ cái' });
  const part = card.partOfSpeech ? `(${card.partOfSpeech}) ` : '';
  const prompt = el('h3', {}, `${part}${card.note} · ${round.count} chữ cái`);
  const answer = el('div', { class: 'vr-letter-board', 'aria-label': 'Hàng đáp án', role: 'group' });
  const pool = el('div', { class: 'vr-letter-board', 'aria-label': 'Các chữ có thể chọn', role: 'group' });
  const status = el('p', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const controls = el('div', { class: 'vlib-actions' });
  let errors = 0, usedHint = false, finished = false;

  function render(moveFocus = true) {
    if (finished) return;
    answer.replaceChildren();
    pool.replaceChildren();
    const active = round.openSlot()?.group;
    for (const item of round.layout) {
      if (item.separator !== undefined) {
        for (const row of [answer, pool]) {
          row.append(el('span', { class: 'vr-letter-separator', 'aria-hidden': 'true' }, item.separator));
        }
        continue;
      }
      const group = item.group;
      const state = round.groups[group];
      const slots = el('div', { class: 'vr-letter-group' });
      const tiles = el('div', { class: 'vr-letter-group' });
      for (const [index, tile] of state.slots.entries()) {
        if (!tile) {
          slots.append(el('span', { class: 'vr-letter-tile vr-letter-empty', 'aria-label': `Ô trống ${index + 1}` }, '□'));
          continue;
        }
        const slot = button(tile.letter, () => { if (round.remove(group, index)) render(); }, 'vr-letter-tile vr-letter-placed');
        slot.disabled = state.hints.has(index);
        slot.lang = 'en';
        slot.setAttribute('aria-label', slot.disabled ? `Chữ ${tile.letter} từ gợi ý` : `Gỡ chữ ${tile.letter}`);
        slots.append(slot);
      }
      for (const tile of state.tiles) {
        const choice = button(tile.letter, () => play(() => round.place(group, tile.id)), 'vr-letter-tile');
        choice.disabled = active !== group || state.slots.includes(tile);
        choice.lang = 'en';
        choice.setAttribute('aria-label', `Đặt chữ ${tile.letter}`);
        tiles.append(choice);
      }
      answer.append(slots);
      pool.append(tiles);
    }
    if (moveFocus) root.focus({ preventScroll: true });
  }

  function play(action) {
    if (finished || !action()) return;
    answer.classList.remove('vr-letters-shake');
    if (!round.complete()) { render(); return; }
    if (round.correct()) { showWord(true); return; }
    errors++;
    round.reset();
    render();
    status.textContent = `Chưa đúng. Hãy xếp lại. Số lần sai: ${errors}.`;
    void answer.offsetWidth;
    answer.classList.add('vr-letters-shake');
  }

  function showWord(matched) {
    if (finished) return;
    finished = true;
    status.textContent = matched ? 'Đã xếp đúng.' : 'Đáp án tham khảo.';
    const result = el('div', { class: 'vr-reference' }, el('h3', { lang: 'en' }, card.word));
    const pronunciation = card.pronunciation || card.phonetic;
    if (typeof pronunciation === 'string' && pronunciation.trim()) result.append(el('p', { lang: 'en' }, pronunciation));
    if (typeof globalThis.SpeechSynthesisUtterance === 'function' && globalThis.speechSynthesis) {
      result.append(button('Phát âm', () => {
        const utterance = new SpeechSynthesisUtterance(card.word);
        utterance.lang = 'en-US';
        globalThis.speechSynthesis.speak(utterance);
      }));
    }
    const next = button('Tiếp tục', () => {
      if (next.disabled) return;
      next.disabled = true;
      onFinish({ matched, correct: matched && !errors && !usedHint, errors, usedHint, revealed: !matched });
    }, 'vlib-button vlib-primary');
    result.append(next);
    root.replaceChildren(status, result);
    next.focus();
  }

  controls.append(button('Gợi ý', () => play(() => {
    if (!round.hint()) return false;
    usedHint = true;
    status.textContent = 'Đã đặt một chữ đúng.';
    return true;
  })), button('Xem đáp án', () => showWord(false)));
  root.append(prompt, answer, pool, status, controls);
  root.addEventListener('keydown', event => {
    if (finished || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Backspace') {
      event.preventDefault();
      if (round.backspace()) render();
    } else if (singleLetter.test(event.key)) {
      event.preventDefault();
      play(() => round.type(event.key));
    }
  });
  render(false);
  return root;
}
