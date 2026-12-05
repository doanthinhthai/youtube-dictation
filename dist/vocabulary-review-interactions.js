import { wordDetails } from './vocabulary.js';

export function swipeGrade({ dx, dy, width, elapsed }) {
  const distance = Math.abs(dx);
  if (!(width > 0) || distance <= Math.abs(dy)) return null;
  const fast = distance >= 32 && elapsed > 0 && distance / elapsed >= 0.55;
  return distance >= width / 4 || fast ? dx > 0 : null;
}

export function matchColumns(cards, random = Math.random) {
  function shuffle() {
    const column = [...cards];
    for (let last = column.length - 1; last > 0; last--) {
      const next = Math.floor(random() * (last + 1));
      [column[last], column[next]] = [column[next], column[last]];
    }
    return column;
  }
  return [shuffle(), shuffle()];
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(className, label) {
  const node = element('button', className, label);
  node.type = 'button';
  return node;
}

function phrase(tag, className, text, lang) {
  const node = element(tag, className, text);
  node.lang = lang;
  return node;
}

const meaningOf = card => card.meaning || card.note || '';

function addFlashcardSwipe(face, submitGrade) {
  let drag = null;
  let suppressClick = false;

  face.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    suppressClick = false;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      start: event.timeStamp, width: face.getBoundingClientRect().width,
    };
    face.setPointerCapture(event.pointerId);
  });

  face.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const horizontal = Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy);
    const offset = Math.max(-80, Math.min(80, dx / 2));
    face.classList.toggle('is-dragging', horizontal);
    face.style.setProperty('--vr-swipe-offset', `${horizontal ? offset : 0}px`);
  });

  function reset() {
    drag = null;
    face.classList.remove('is-dragging');
    face.style.removeProperty('--vr-swipe-offset');
  }

  face.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const grade = swipeGrade({ dx, dy, width: drag.width, elapsed: event.timeStamp - drag.start });
    suppressClick = grade !== null || Math.hypot(dx, dy) > 10;
    reset();
    if (grade !== null) submitGrade(grade);
  });

  for (const type of ['pointercancel', 'lostpointercapture']) {
    face.addEventListener(type, event => {
      if (event.pointerId === drag?.id) reset();
    });
  }

  face.addEventListener('click', event => {
    if (suppressClick && event.detail > 0) event.stopImmediatePropagation();
  });
}

export function flashcardWidget(card, { direction, grade, undo, canUndo, revealed = false, onFlip }) {
  const widget = element('div', 'vr-interaction vr-flashcard');
  widget.tabIndex = -1;
  const face = button('vr-flashcard-face');
  face.setAttribute('aria-keyshortcuts', 'Space');
  const meaning = meaningOf(card) || 'Chưa có nghĩa tiếng Việt';
  const englishFirst = direction !== 'vi-en';
  const front = element('span', 'vr-flashcard-front');
  front.append(
    element('span', 'vr-language', englishFirst ? 'Tiếng Anh' : 'Tiếng Việt'),
    phrase('span', 'vr-flashcard-word', englishFirst ? card.word : meaning, englishFirst ? 'en' : 'vi'),
    element('span', 'vr-flashcard-flip', 'Hiện đáp án'),
  );

  const back = element('span', 'vr-flashcard-back');
  back.append(phrase('span', 'vr-flashcard-word', card.word, 'en'));
  const part = card.partOfSpeech || card.part;
  if (part) back.append(phrase('span', 'vr-flashcard-part', part, 'en'));
  back.append(phrase('span', 'vr-flashcard-meaning', meaning, 'vi'));
  const example = card.example || card.context;
  if (example) back.append(phrase('span', 'vr-flashcard-example', example, 'en'));
  const { family } = wordDetails(card);
  if (family.length) {
    const wordFamily = element('span', 'vr-flashcard-family');
    wordFamily.append(element('span', 'vr-language', 'Họ từ'));
    for (const member of family) {
      const line = element('span');
      const label = member.part ? `${member.word} (${member.part})` : member.word;
      line.append(phrase('strong', '', label, 'en'));
      if (member.note) line.append(phrase('span', '', ` – ${member.note}`, 'vi'));
      wordFamily.append(line);
    }
    back.append(wordFamily);
  }
  back.append(element('span', 'vr-flashcard-flip', 'Về mặt trước'));
  face.append(front, back);
  widget.append(face);

  const actions = element('div', 'vr-flashcard-actions');
  const missed = button('vr-action vr-action-missed', '← Chưa nhớ');
  const recalled = button('vr-action vr-action-recalled', 'Đã nhớ →');
  const undoButton = button('vr-action', 'Hoàn tác');
  missed.setAttribute('aria-keyshortcuts', 'ArrowLeft');
  recalled.setAttribute('aria-keyshortcuts', 'ArrowRight');
  undoButton.setAttribute('aria-keyshortcuts', 'Backspace Control+Z Meta+Z');
  undoButton.disabled = !canUndo;
  actions.append(missed, recalled, undoButton);

  let pronounce;
  if (globalThis.speechSynthesis && typeof globalThis.SpeechSynthesisUtterance === 'function') {
    pronounce = button('vr-action', 'Nghe phát âm');
    pronounce.addEventListener('click', () => {
      const utterance = new SpeechSynthesisUtterance(card.word);
      utterance.lang = 'en-US';
      speechSynthesis.cancel();
      speechSynthesis.speak(utterance);
    });
    actions.append(pronounce);
  }
  widget.append(actions);
  widget.append(element('p', 'vr-interaction-hint', 'Vuốt hoặc dùng ← và → để chấm. Dùng phím cách để lật thẻ.'));

  function render() {
    front.hidden = revealed;
    back.hidden = !revealed;
    if (pronounce) pronounce.hidden = !revealed;
    face.setAttribute('aria-pressed', String(revealed));
  }

  function flip() {
    revealed = !revealed;
    render();
    onFlip?.(revealed);
  }

  addFlashcardSwipe(face, grade);
  face.addEventListener('click', flip);
  missed.addEventListener('click', () => grade(false));
  recalled.addEventListener('click', () => grade(true));
  undoButton.addEventListener('click', undo);
  widget.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey) return;
    if (canUndo && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      grade(event.key === 'ArrowRight');
    } else if (event.key === 'Backspace' && canUndo) {
      event.preventDefault();
      undo();
    } else if (event.key === ' ' && event.target === widget) {
      event.preventDefault();
      flip();
    }
  });
  render();
  return widget;
}

let matchWidgetCount = 0;

export function matchWidget(cards, { direction, onComplete }) {
  const widget = element('div', 'vr-interaction vr-match');
  widget.tabIndex = -1;
  const board = element('div', 'vr-match-board');
  const feedback = element('p', 'vr-match-feedback');
  feedback.setAttribute('role', 'status');
  const instruction = 'Chọn một ô ở cột trái rồi chọn ô tương ứng ở cột phải.';
  feedback.textContent = instruction;
  const errors = new Map(cards.map(card => [card.id, 0]));
  const matched = new Set();
  const [first, second] = matchColumns(cards);
  const firstButtons = new Map();
  const secondButtons = new Map();
  const prefix = `vr-match-${++matchWidgetCount}`;
  let selected = null;
  let wrong = null;

  function clearWrong() {
    wrong?.classList.remove('is-wrong');
    wrong = null;
  }

  function chooseFirst(card) {
    clearWrong();
    if (selected) firstButtons.get(selected.id).setAttribute('aria-pressed', 'false');
    selected = selected?.id === card.id ? null : card;
    if (selected) firstButtons.get(card.id).setAttribute('aria-pressed', 'true');
    feedback.textContent = selected ? 'Chọn ô tương ứng ở cột phải.' : instruction;
  }

  function showResults() {
    const heading = element('h3', 'vr-match-result-title', 'Kết quả vòng ghép cặp');
    const list = element('ul', 'vr-match-results');
    for (const card of cards) {
      const row = element('li');
      const pair = element('span', 'vr-match-result-pair');
      pair.append(phrase('strong', '', card.word, 'en'), ' – ', phrase('span', '', meaningOf(card), 'vi'));
      row.append(pair, element('span', 'vr-match-errors', `${errors.get(card.id)} lần sai`));
      list.append(row);
    }
    const next = button('vr-action vr-action-recalled', 'Tiếp tục');
    next.addEventListener('click', () => onComplete(new Map(errors)), { once: true });
    widget.replaceChildren(heading, feedback, list, next);
    feedback.textContent = `Đúng! Đã ghép đủ ${cards.length} cặp.`;
    heading.tabIndex = -1;
    heading.focus();
  }

  function chooseSecond(card) {
    clearWrong();
    if (!selected) {
      feedback.textContent = instruction;
      return;
    }
    if (selected.id !== card.id) {
      const count = errors.get(selected.id) + 1;
      errors.set(selected.id, count);
      const left = firstButtons.get(selected.id);
      selected = null;
      left.setAttribute('aria-pressed', 'false');
      wrong = secondButtons.get(card.id);
      // Restart the visual feedback when the same incorrect choice is clicked again.
      void wrong.offsetWidth;
      wrong.classList.add('is-wrong');
      feedback.textContent = `Chưa khớp. Ô đã chọn ở cột trái có ${count} lần sai. Chọn lại một ô ở cột trái.`;
      left.focus();
      return;
    }

    const left = firstButtons.get(card.id);
    const right = secondButtons.get(card.id);
    for (const tile of [left, right]) {
      tile.disabled = true;
      tile.classList.add('is-matched');
      tile.removeAttribute('aria-pressed');
      tile.append(element('span', 'vr-match-check', '✓'));
    }
    selected = null;
    matched.add(card.id);

    if (matched.size === cards.length) {
      showResults();
      return;
    }
    feedback.textContent = `Đúng! Đã ghép ${matched.size}/${cards.length} cặp.`;
    firstButtons.get(first.find(item => !matched.has(item.id)).id).focus();
  }

  function makeColumn(items, english, buttons, choose, isFirst) {
    const column = element('div', 'vr-match-column');
    const name = english ? 'Tiếng Anh' : 'Tiếng Việt';
    column.setAttribute('role', 'group');
    column.setAttribute('aria-label', name);
    column.append(element('span', 'vr-language', name));
    for (const [index, card] of items.entries()) {
      const label = english ? card.word : meaningOf(card);
      const row = element('div', 'vr-match-row');
      const tile = button('vr-match-tile');
      tile.append(phrase('span', 'vr-match-label', label, english ? 'en' : 'vi'));
      if (isFirst) tile.setAttribute('aria-pressed', 'false');
      tile.addEventListener('click', () => choose(card));
      buttons.set(card.id, tile);
      row.append(tile);

      if (!english) {
        const full = phrase('p', 'vr-match-full', label, 'vi');
        full.id = `${prefix}-${index}`;
        full.hidden = true;
        const reveal = button('vr-match-reveal', '…');
        reveal.setAttribute('aria-label', 'Hiện toàn bộ nghĩa tiếng Việt');
        reveal.setAttribute('aria-controls', full.id);
        reveal.setAttribute('aria-expanded', 'false');
        reveal.title = 'Hiện toàn bộ nghĩa tiếng Việt';
        reveal.addEventListener('click', () => {
          full.hidden = !full.hidden;
          const action = full.hidden ? 'Hiện toàn bộ nghĩa tiếng Việt' : 'Thu gọn nghĩa tiếng Việt';
          reveal.textContent = full.hidden ? '…' : '−';
          reveal.setAttribute('aria-expanded', String(!full.hidden));
          reveal.setAttribute('aria-label', action);
          reveal.title = action;
        });
        row.append(reveal, full);
      }
      column.append(row);
    }
    return column;
  }

  const englishFirst = direction !== 'vi-en';
  board.append(makeColumn(first, englishFirst, firstButtons, chooseFirst, true),
    makeColumn(second, !englishFirst, secondButtons, chooseSecond, false));
  widget.append(feedback, board);
  return widget;
}
