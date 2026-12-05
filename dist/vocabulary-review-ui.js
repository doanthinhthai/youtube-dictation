import { tokens } from './core.js';
import { gradeLevelReview, levelPrompts, spellingMatches, wordDetails, wordLevel } from './vocabulary.js';
import { createReviewRun, reviewMethods, reviewOptions, saveReviewGrade } from './vocabulary-review.js';
import { createSnapshotReviewSource } from './vocabulary-review-source.js';
import { flashcardWidget, matchWidget } from './vocabulary-review-interactions.js';
import { canArrangeLetters, letterExercise } from './vocabulary-letters.js';
import { sentenceExercise } from './vocabulary-sentence.js';

const groupNames = { word: 'Từ chính', family: 'Họ từ', preposition: 'Giới từ' };

function node(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  el.append(...children.filter(child => child != null));
  return el;
}

function action(label, onClick, primary = false) {
  const button = node('button', { type: 'button', class: primary ? 'vlib-button vlib-primary' : 'vlib-button' }, label);
  button.addEventListener('click', onClick);
  return button;
}

function select(entries, value) {
  const control = node('select', {}, ...entries.map(([id, title]) => node('option', { value: id }, title)));
  control.value = value;
  return control;
}

function field(label, input) {
  return node('label', { class: 'vlib-field' }, node('span', {}, label), input);
}

function textAnswer() {
  return node('input', { name: 'answer', type: 'text', lang: 'en', maxlength: 180,
    spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
}

function settingsKey(owner) {
  return 'dicta:vocab:review:' + encodeURIComponent(owner ?? 'guest');
}

function previousSettings(owner) {
  try { return reviewOptions(JSON.parse(localStorage.getItem(settingsKey(owner)))); }
  catch { return reviewOptions(); }
}

function storeSettings(owner, settings) {
  try { localStorage.setItem(settingsKey(owner), JSON.stringify(settings)); }
  catch { /* The current session can continue without saved preferences. */ }
}

function durationText(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes} phút ${seconds % 60} giây` : `${seconds} giây`;
}

function reference(card) {
  const { family, prepositions } = wordDetails(card);
  const items = [
    ...family.map(entry => node('li', {}, node('b', { lang: 'en' }, entry.word), ` · ${entry.note ?? ''}`)),
    ...prepositions.map(entry => node('li', {}, node('b', { lang: 'en' },
      entry.phrase || entry.prompt.replace('___', () => entry.answer)), entry.meaning ? ` · ${entry.meaning}` : null)),
  ];
  return node('div', { class: 'vr-reference' }, node('h3', { lang: 'en' }, card.word), node('p', {}, card.note),
    card.context ? node('p', { lang: 'en' }, card.context) : null, items.length ? node('ul', {}, ...items) : null);
}

export function showVocabularyReview({ owner, initialDeckId, readDecks, createSource, saveSchedule, saveExample, checkAi, sessionStore, onClose }) {
  const originalFocus = document.activeElement;
  const titleId = 'dicta-review-heading';
  const heading = node('h2', { id: titleId, tabindex: -1 }, 'Ôn tập');
  const modal = node('dialog', { class: 'vlib-dialog vr-dialog', 'aria-labelledby': titleId });
  const content = node('div', { class: 'vlib-form vr-content' });
  const announcement = node('p', { class: 'vlib-sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const progress = node('progress', { max: 1, value: 0, 'aria-label': 'Tiến độ ôn tập' });
  const progressText = node('p', { class: 'vlib-status' });
  const skipText = node('p', { class: 'vlib-status', hidden: '' });
  const progressWrap = node('div', { class: 'vr-progress', hidden: '' }, progressText, progress, skipText);
  const issue = node('p', { class: 'vlib-error', role: 'alert' });
  const storageStatus = node('p', { class: 'vlib-status vr-storage-status', role: 'status' });
  const close = action('Thoát', () => exit());
  const cancel = new AbortController();
  const preferences = previousSettings(owner);
  let options = { ...preferences, deckId: initialDeckId ?? null, scope: initialDeckId ? preferences.scope : 'due' };
  let decks = [], source, run, stage = 'setup', request = 0, changed = false;
  let sessionId, savedSession, writes = Promise.resolve();

  function store(action) {
    writes = writes.then(action).catch(() => {
      storageStatus.textContent = 'Chưa lưu được phiên ôn trên thiết bị. Bạn vẫn có thể ôn trong tab này.';
    });
    return writes;
  }

  function persistPosition() {
    if (!sessionId || !sessionStore || !run) return;
    const id = sessionId, settings = options, state = run.checkpoint();
    void store(() => sessionStore.save(owner, id, { settings, run: state }));
  }

  function exit() {
    if ((stage === 'review' || stage === 'loading') && !window.confirm('Thoát lượt ôn này? Các lần ôn đã lưu vẫn được giữ.')) return;
    cancel.abort();
    modal.close();
  }

  function setView(next, title, body, focus) {
    if (!modal.open) return;
    stage = next;
    heading.textContent = title;
    content.replaceChildren(body);
    progressWrap.hidden = next === 'setup' || !run;
    issue.textContent = '';
    if (focus) (typeof focus === 'string' ? body.querySelector(focus) : focus)?.focus();
    else heading.focus();
  }

  function progressUpdate() {
    const data = run.summary();
    const available = Math.max(data.answered, data.total - data.unmatched - data.removed - data.conflicts);
    progress.max = Math.max(1, available);
    progress.value = available ? data.answered : 0;
    progressText.textContent = `${data.answered}/${available} thẻ đã ôn`;
    skipText.hidden = (!data.skipped && !data.skippedWords) || stage === 'summary';
    skipText.textContent = [
      data.skipped ? `Bỏ qua ${data.skipped} thẻ thiếu nghĩa.` : '',
      data.skippedWords ? `Bỏ qua ${data.skippedWords} thẻ có từ không dùng được để xếp chữ.` : '',
    ].filter(Boolean).join(' ');
    return data;
  }

  function setup() {
    const deck = select([['', 'Tất cả thẻ'], ...decks.map(item => [item.id, item.name])], options.deckId ?? '');
    if (deck.selectedIndex < 0) deck.value = '';
    const scope = select([['due', 'Đến hạn'], ['now', 'Ôn ngay']], options.scope);
    const limit = select([[10,'10'],[20,'20'],[30,'30'],['all','Tất cả']], options.limit);
    const order = select([['due','Đến hạn sớm nhất trước'],['random','Ngẫu nhiên']], options.order);
    const method = select(Object.entries(reviewMethods), options.method);
    const direction = select([['en-vi','Anh → Việt'],['vi-en','Việt → Anh']], options.direction);
    const directionField = field('Chiều ôn', direction);
    const sentenceStep = node('input', { type: 'checkbox' });
    sentenceStep.checked = options.sentenceStep;
    const sentenceField = node('label', { class: 'vlib-check vr-sentence-setting' }, sentenceStep, 'Viết câu sau khi xếp đúng');
    const start = node('button', { type: 'submit', class: 'vlib-button vlib-primary' }, 'Bắt đầu ôn');
    const hint = node('p', { class: 'vlib-status' });
    const choices = node('div', { class: 'vlib-actions' }, start);
    if (savedSession) choices.append(action('Tiếp tục lượt trước', () => {
      void startSession(savedSession.settings, { resume: savedSession, remember: false });
    }));
    const form = node('form', { class: 'vr-settings' }, field('Phạm vi', deck), field('Thời điểm ôn', scope),
      field('Số thẻ', limit), field('Thứ tự', order), field('Phương pháp', method), directionField, sentenceField, hint,
      choices);
    function explain() {
      directionField.hidden = !['flashcard','match'].includes(method.value);
      sentenceField.hidden = method.value !== 'letters';
      hint.textContent = scope.value === 'due' && method.value === 'level'
        ? 'Lượt này cập nhật level và ngày ôn.' : 'Lượt này dùng để luyện tập. Level và ngày ôn giữ nguyên.';
    }
    method.addEventListener('change', explain);
    scope.addEventListener('change', explain);
    explain();
    form.addEventListener('submit', event => {
      event.preventDefault();
      void startSession(reviewOptions({ deckId: deck.value, scope: scope.value, limit: limit.value, order: order.value,
        method: method.value, direction: direction.value, sentenceStep: sentenceStep.checked }));
    });
    setView('setup', 'Ôn tập', form, deck);
  }

  async function startSession(settings, { nextSource, cursor, resume, remember = true } = {}) {
    const token = ++request;
    options = settings;
    run = null;
    setView('loading', 'Ôn tập', node('p', { role: 'status' }, 'Đang chuẩn bị lượt ôn…'));
    try {
      const read = nextSource ?? await createSource(settings, cancel.signal, resume?.snapshot);
      if (!modal.open || token !== request) return;
      source = read;
      run = createReviewRun(settings, source, { continuation: cursor, checkpoint: resume?.state });
      sessionId = resume?.id;
      if (sessionStore && source.snapshot && !resume) {
        const id = crypto.randomUUID(), current = run;
        await store(async () => {
          if (await sessionStore.start(owner, id, read.snapshot, settings, current.checkpoint())) {
            sessionId = id;
            savedSession = null;
          } else storageStatus.textContent = 'Một tab khác vừa đổi phiên đã lưu. Lượt này tiếp tục trong tab hiện tại.';
        });
      }
      if (!modal.open || token !== request) return;
      if (remember) storeSettings(owner, settings);
      await next();
    } catch (error) {
      if (!modal.open || token !== request) return;
      setup();
      issue.textContent = error.message;
    }
  }

  async function next() {
    if (!modal.open) return;
    const token = ++request;
    const current = run;
    setView('loading', reviewMethods[options.method], node('p', { role: 'status' }, 'Đang tải thẻ…'));
    try {
      if (options.method === 'match') {
        const cards = await current.round();
        if (!modal.open || token !== request) return;
        persistPosition();
        progressUpdate();
        if (!cards.length) { summarize(); return; }
        const widget = matchWidget(cards, { direction: options.direction, onComplete(errors) {
          current.rateRound(errors);
          persistPosition();
          void next();
        } });
        setView('review', reviewMethods.match, widget);
        announcement.textContent = `Vòng ghép ${cards.length} cặp.`;
        return;
      }
      let card = await current.card();
      while (card && ((['level','spelling'].includes(options.method) && !tokens(card.word).length) ||
        (options.method === 'letters' && !canArrangeLetters(card.word)))) {
        current.skipUnavailable();
        card = await current.card();
      }
      if (!modal.open || token !== request) return;
      persistPosition();
      const data = progressUpdate();
      if (!card) { summarize(); return; }
      if (options.method === 'flashcard') {
        const widget = flashcardWidget(card, { direction: options.direction, canUndo: current.canUndo(),
          grade(known) { current.rateFlashcard(known); persistPosition(); void next(); },
          undo() { if (current.undoFlashcard()) { persistPosition(); void next(); } },
        });
        setView('review', reviewMethods.flashcard, widget, widget);
      } else if (options.method === 'spelling') showSpelling(card);
      else if (options.method === 'letters') showLetters(card);
      else showLevel(card);
      announcement.textContent = `Thẻ tiếp theo. Đã ôn ${data.answered} thẻ.`;
    } catch (error) {
      if (!modal.open || token !== request) return;
      const retry = action('Thử lại', () => void next(), true);
      setView('review', reviewMethods[options.method], retry, retry);
      issue.textContent = error.message;
    }
  }

  function showLetters(card) {
    const current = run;
    const widget = letterExercise(card, { onFinish({ correct, matched, errors, usedHint, revealed }) {
      if (!modal.open || current !== run) return;
      run.rateCard(correct, { errors, usedHint, revealed });
      persistPosition();
      progressUpdate();
      if (!matched || !options.sentenceStep) {
        void next();
        return;
      }
      const practice = sentenceExercise(card, {
        checkAi, signal: cancel.signal,
        onContinue: () => void next(),
        onSave: saveExample && (async sentence => {
          const saved = await saveExample(sentence, card);
          if (saved) changed = true;
          return saved;
        }),
      });
      setView('review', 'Viết câu ví dụ', practice, 'textarea');
    } });
    setView('review', reviewMethods.letters, widget, widget);
  }

  function showSpelling(card) {
    const input = textAnswer();
    input.required = true;
    const submit = node('button', { type: 'submit', class: 'vlib-button vlib-primary' }, 'Kiểm tra');
    const reveal = action('Xem đáp án', () => finish(false, ''));
    const form = node('form', { class: 'vr-spell' }, node('h3', {}, card.note),
      field('Từ tiếng Anh', input), node('div', { class: 'vlib-actions' }, reveal, submit));
    form.addEventListener('submit', event => {
      event.preventDefault();
      const typed = input.value.trim();
      if (typed) finish(spellingMatches(card.word, typed), typed);
    });
    setView('review', reviewMethods.spelling, form, input);
    function finish(correct, typed) {
      run.rateCard(correct);
      persistPosition();
      progressUpdate();
      const advance = action('Tiếp tục', () => void next(), true);
      setView('review', reviewMethods.spelling, node('div', { class: 'vr-reference' },
        node('p', { role: 'status', class: correct ? 'vr-correct' : 'vr-incorrect' }, correct ? 'Chính xác' : 'Cần ôn lại'),
        node('p', { lang: 'en' }, card.word), !correct && typed ? node('p', {}, 'Bạn viết ', node('span', { lang: 'en' }, typed)) : null,
        card.context ? node('p', { lang: 'en' }, card.context) : null, advance), advance);
      announcement.textContent = correct ? 'Chính xác.' : 'Cần ôn lại.';
    }
  }

  function showLevel(card, prepared = false) {
    const level = wordLevel(card);
    if (level === 1 && !card.lastReviewed && !prepared) {
      const ready = action('Bắt đầu kiểm tra', () => showLevel(card, true), true);
      setView('review', reviewMethods.level, node('div', { class: 'vr-reference' },
        node('p', {}, `Level ${level}/5`), reference(card), ready), ready);
      return;
    }
    const prompts = levelPrompts(card, { partial: true });
    const inputs = prompts.map(prompt => field(
      [groupNames[prompt.group], prompt.part, prompt.question, prompt.meaning].filter(Boolean).join(' · '), textAnswer()));
    const submit = node('button', { type: 'submit', class: 'vlib-button vlib-primary' }, 'Kiểm tra');
    const form = node('form', { class: 'vr-spell' }, node('p', {}, `Level ${level}/5`), ...inputs, submit);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const current = run;
      const grade = gradeLevelReview(card, new FormData(form).getAll('answer'), new Date(), { partial: true });
      submit.disabled = true;
      issue.textContent = '';
      try {
        const saved = await saveReviewGrade(options, card, grade, saveSchedule);
        if (saved === 'conflict') {
          current.skipConflict();
          persistPosition();
          if (!modal.open || current !== run) return;
          progressUpdate();
          const advance = action('Tiếp tục', () => void next(), true);
          setView('review', reviewMethods.level, node('div', { class: 'vr-reference' },
            node('p', { role: 'status' }, 'Thẻ này đã được ôn trên thiết bị khác.'), advance), advance);
          announcement.textContent = 'Thẻ này đã được ôn trên thiết bị khác.';
          return;
        }
        if (saved) changed = true;
        if (current !== run) return;
        current.rateCard(grade.passed);
        persistPosition();
        if (!modal.open) return;
        progressUpdate();
        const advance = action('Tiếp tục', () => void next(), true);
        const timing = saved ? node('p', {}, grade.passed
          ? `Level ${grade.word.level}/5 · Ôn tiếp ngày ${grade.word.due.split('-').reverse().join('/')}`
          : `Giữ Level ${level}/5. Thẻ vẫn đến hạn hôm nay.`) : null;
        const checks = node('ol', { class: 'vr-checks' }, ...grade.checks.map(check => node('li', {},
          node('strong', {}, `${groupNames[check.group]} · ${check.correct ? 'Đúng' : 'Cần ôn lại'}`),
          node('p', {}, check.question), node('b', { lang: 'en' }, check.answer),
          !check.correct && check.typed ? node('p', {}, 'Bạn viết ', node('span', { lang: 'en' }, check.typed)) : null)));
        setView('review', reviewMethods.level, node('div', { class: 'vr-reference' },
          node('p', { role: 'status', class: grade.passed ? 'vr-correct' : 'vr-incorrect' },
            grade.passed ? 'Chính xác' : 'Cần ôn lại'), timing, checks, advance), advance);
        announcement.textContent = grade.passed ? 'Chính xác.' : 'Cần ôn lại.';
      } catch (error) {
        if (modal.open) issue.textContent = error.message;
        submit.disabled = false;
      }
    });
    setView('review', reviewMethods.level, form, 'input');
  }

  function summarize() {
    const data = progressUpdate();
    skipText.hidden = true;
    const warnings = [data.skipped ? `Bỏ qua ${data.skipped} thẻ thiếu nghĩa.` : '',
      data.skippedWords ? `Bỏ qua ${data.skippedWords} thẻ có từ không dùng được để xếp chữ.` : '',
      data.unmatched ? `Có ${data.unmatched} thẻ chưa thể ôn bằng phương pháp này.` : '',
      data.removed ? `Bỏ qua ${data.removed} thẻ đã xóa hoặc không còn truy cập được.` : '',
      data.conflicts ? `Bỏ qua ${data.conflicts} thẻ đã được ôn trên thiết bị khác.` : '',
      data.offline ? 'Kết quả dựa trên các thẻ đã lưu ngoại tuyến.' : '',
    ].filter(Boolean).map(message => node('p', { class: 'vlib-status' }, message));
    const actions = node('div', { class: 'vlib-actions' });
    const summary = node('section', { class: 'vr-reference' });
    if (!data.answered && !data.total && options.scope === 'due') {
      summary.append(node('p', {}, 'Chưa có thẻ phù hợp đến hạn. Bạn có thể chọn Ôn ngay.'),
        ...warnings, actions);
      actions.append(action('Ôn ngay', () => void startSession({ ...options, scope: 'now' }), true),
        action('Đổi thiết lập', setup));
      setView('summary', 'Chưa có thẻ đến hạn', summary);
      return;
    }
    summary.append(node('p', { role: 'status' },
      `${data.answered} thẻ · ${data.accuracy}% đúng · ${durationText(data.duration)}`), ...warnings);
    if (options.method === 'letters' && (data.letters.errors || data.letters.hints || data.letters.revealed)) {
      summary.append(node('p', { class: 'vlib-status' },
        `${data.letters.errors} lần xếp sai · ${data.letters.hints} thẻ dùng gợi ý · ${data.letters.revealed} thẻ xem đáp án`));
    }
    if (data.missed.length) {
      const list = node('ul', { class: 'vr-missed' });
      let offset = 0;
      const more = action('Xem thêm từ sai', appendMisses);
      function appendMisses() {
        for (const card of data.missed.slice(offset, offset + 40)) {
          list.append(node('li', {}, node('b', { lang: 'en' }, card.word), ` · ${card.note}`));
        }
        offset += 40;
        more.hidden = offset >= data.missed.length;
      }
      appendMisses();
      summary.append(node('h3', {}, 'Từ cần ôn lại'), list, more);
      actions.append(action('Ôn lại các từ sai', () => {
        const settings = { ...options, scope: 'now', limit: 'all' };
        const misses = data.missed;
        const currentSource = source;
        const nextSource = currentSource.resolve
          ? createSnapshotReviewSource({ entries: misses.map(({ id }) => ({ id })), total: misses.length, skipped: 0,
            offline: currentSource.snapshot?.offline }, ids => currentSource.resolve(ids.map(id => ({ id }))),
          { offline: data.offline })
          : async ({ after, limit }) => {
          const offset = after?.offset ?? 0, end = offset + limit;
          return { cards: misses.slice(offset, end), total: misses.length,
            next: end < misses.length ? { offset: end } : null, skipped: 0 };
        };
        void startSession(settings, { nextSource, remember: false });
      }, true));
    }
    actions.append(action('Ôn tiếp', () => {
      const cursor = run.continuation();
      if (cursor) void startSession(options, { nextSource: source, cursor });
      else setup();
    }, !data.missed.length));
    if (options.method === 'flashcard' && run.canUndo()) {
      const undo = action('Hoàn tác thẻ vừa ôn', () => { if (run.undoFlashcard()) { persistPosition(); void next(); } });
      actions.append(undo);
      summary.addEventListener('keydown', event => {
        if (event.key === 'Backspace' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z')) {
          event.preventDefault();
          undo.click();
        }
      });
    }
    summary.append(actions);
    setView('summary', 'Kết quả ôn tập', summary, actions.querySelector('button'));
  }

  modal.append(node('header', { class: 'vlib-dialog-head vr-head' }, heading, close),
    progressWrap, issue, storageStatus, announcement, content);
  modal.addEventListener('cancel', event => { event.preventDefault(); exit(); });
  modal.addEventListener('close', () => {
    if (sessionId && sessionStore) {
      const id = sessionId;
      if (stage === 'summary') void store(() => sessionStore.finish(owner, id));
      else persistPosition();
    }
    cancel.abort();
    request++;
    modal.remove();
    if (originalFocus?.isConnected) originalFocus.focus();
    onClose?.(changed);
  }, { once: true });
  document.body.append(modal);
  modal.showModal();
  setView('setup', 'Ôn tập', node('p', { role: 'status' }, 'Đang tải danh sách bộ…'));
  void Promise.allSettled([
    Promise.resolve().then(() => readDecks()),
    Promise.resolve().then(() => sessionStore?.read(owner)),
  ]).then(([deckResult, savedResult]) => {
    if (!modal.open) return;
    if (deckResult.status === 'fulfilled') decks = deckResult.value;
    if (savedResult.status === 'fulfilled') savedSession = savedResult.value;
    else storageStatus.textContent = 'Chưa mở được phiên ôn đã lưu trên thiết bị.';
    setup();
    if (deckResult.status === 'rejected') issue.textContent = deckResult.reason.message;
  });
  return modal;
}
