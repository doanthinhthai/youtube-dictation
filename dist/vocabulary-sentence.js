const wordPattern = /\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu;
const wordsIn = text => text.normalize('NFC').match(wordPattern) ?? [];
const wordKey = word => word.toLowerCase().replace(/’/g, "'");

function variants(word) {
  const forms = new Set([word, word + 's']);
  if (!/^[a-z]+$/.test(word)) return forms;
  forms.add(word + 'es');
  if (word.endsWith('e')) {
    forms.add(word + 'd');
    forms.add(word.slice(0, -1) + 'ing');
  } else {
    forms.add(word + 'ed');
    forms.add(word + 'ing');
  }
  forms.add(word + 'ly');
  if (/[^aeiou]le$/.test(word)) forms.add(word.slice(0, -1) + 'y');
  if (word.endsWith('ue')) forms.add(word.slice(0, -1) + 'ly');
  if (word.endsWith('ie')) forms.add(word.slice(0, -2) + 'ying');
  if (/[^aeiou]y$/.test(word)) {
    const stem = word.slice(0, -1);
    forms.add(stem + 'ies');
    forms.add(stem + 'ied');
    forms.add(stem + 'ily');
  }
  if (/[^aeiou][aeiou][bcdfghjklmnpqrstvz]$/.test(word)) {
    const stem = word + word.at(-1);
    forms.add(stem + 'ed');
    forms.add(stem + 'ing');
  }
  return forms;
}

function containsWord(sentenceWords, target) {
  const [head, ...tail] = wordsIn(target).map(wordKey);
  if (!head) return false;
  const allowed = variants(head);
  const normalized = sentenceWords.map(wordKey);
  return normalized.some((word, index) => allowed.has(word) && tail.every((part, offset) => part === normalized[index + offset + 1]));
}

export function validateVocabularySentence(sentence, word) {
  const raw = String(sentence ?? ''), text = raw.trim();
  const errors = [], warnings = [];
  const error = (code, message) => errors.push({ code, message });
  const warn = (code, message) => warnings.push({ code, message });
  const words = wordsIn(text);
  if (!text) error('empty', 'Hãy viết một câu tiếng Anh.');
  else if (words.length < 4) error('short', 'Câu cần có ít nhất 4 từ.');
  if ([...raw].length > 200) error('long', 'Câu dài tối đa 200 ký tự.');
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length && letters.filter(letter => /\p{Script=Latin}/u.test(letter)).length * 2 <= letters.length) {
    error('latin', 'Hãy dùng chủ yếu các chữ cái Latin để viết câu tiếng Anh.');
  }
  if (errors.length) return { valid: false, errors, warnings };

  const firstLetter = letters[0];
  if (firstLetter === firstLetter.toLowerCase() && firstLetter !== firstLetter.toUpperCase()) {
    warn('capital', 'Bạn có thể viết hoa chữ đầu câu.');
  }
  if (!/[.!?](?:["'”’»)]*)$/.test(text)) warn('punctuation', 'Bạn có thể thêm dấu kết câu.');
  if (!containsWord(words, String(word ?? ''))) {
    warn('target', 'Chưa tìm thấy từ cần dùng hoặc biến thể thường gặp. Bạn vẫn có thể tiếp tục nếu dùng dạng bất quy tắc.');
  }
  return { valid: true, errors, warnings };
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function button(label, click, primary = false) {
  const action = el('button', { type: 'button', class: primary ? 'vlib-button vlib-primary' : 'vlib-button' }, label);
  action.addEventListener('click', click);
  return action;
}

export function sentenceExercise(card, { onContinue, onSave, checkAi, signal } = {}) {
  const root = el('section', { class: 'vr-sentence', tabindex: -1, 'aria-label': 'Viết câu ví dụ' });
  const previous = typeof card.context === 'string' ? card.context.trim() : '';
  const reference = el('details', { class: 'vr-sentence-reference' }, el('summary', {}, 'Nghĩa và ví dụ hiện có'),
    el('p', {}, card.note || 'Chưa có nghĩa.'),
    el('p', { lang: previous ? 'en' : 'vi' }, previous || 'Thẻ chưa có ví dụ.'));
  const textarea = el('textarea', { rows: 4, lang: 'en', 'aria-describedby': 'vr-sentence-length', spellcheck: 'false' });
  const count = el('p', { id: 'vr-sentence-length', class: 'vlib-status' }, '0/200 ký tự');
  const problem = el('div', { role: 'alert', class: 'vr-sentence-problem' });
  const result = el('div', { role: 'status', 'aria-live': 'polite', class: 'vr-sentence-result' });
  const submit = el('button', { type: 'submit', class: 'vlib-button vlib-primary' }, checkAi ? 'Kiểm tra bằng AI' : 'Kiểm tra');
  const skip = button('Bỏ qua', advance);
  const continueButton = button('Tiếp tục', advance, true);
  continueButton.hidden = true;
  const actions = el('div', { class: 'vlib-actions' }, submit, skip, continueButton);
  const field = el('label', { class: 'vlib-field' }, el('span', {}, `Đặt một câu tiếng Anh với từ “${card.word}”.`), textarea);
  const form = el('form', { class: 'vr-sentence' }, field, count, actions);
  let checked, pending, ended = false, saving = false, saved = false;

  function cancelCheck() {
    pending?.abort();
    pending = undefined;
    submit.disabled = false;
  }

  function isCurrent(attempt) {
    return !ended && !signal?.aborted && checked === attempt && textarea.value === attempt.value
      && root.closest('dialog')?.open !== false;
  }

  function advance() {
    if (ended) return;
    ended = true;
    cancelCheck();
    onContinue?.();
  }

  textarea.addEventListener('input', () => {
    const length = [...textarea.value].length;
    count.textContent = `${length}/200 ký tự`;
    cancelCheck();
    checked = undefined;
    problem.replaceChildren();
    result.replaceChildren();
    continueButton.hidden = true;
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (ended || signal?.aborted || saving || pending || checked?.value === textarea.value) return;
    const attempt = { value: textarea.value };
    checked = attempt;
    const sentence = attempt.value.trim();
    const check = validateVocabularySentence(attempt.value, card.word);
    problem.replaceChildren(...check.errors.map(entry => el('p', {}, entry.message)));
    result.replaceChildren();
    if (!check.valid) {
      continueButton.hidden = true;
      textarea.focus();
      return;
    }
    result.append(el('p', {}, 'Đã kiểm tra cục bộ.'),
      ...check.warnings.map(entry => el('p', {}, entry.message)));
    continueButton.hidden = false;
    submit.disabled = true;
    const corrected = checkAi ? await requestFeedback(attempt, sentence) : '';
    if (isCurrent(attempt)) showSaveOptions(attempt, sentence, corrected);
  });

  async function requestFeedback(attempt, sentence) {
    const controller = new AbortController();
    pending = controller;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const feedback = el('div', { class: 'vr-sentence-ai' }, el('p', {}, 'Đang chấm câu bằng AI…'));
    result.append(feedback);
    try {
      const grade = await checkAi({ word: card.word, meaningVi: card.note ?? '', sentence }, controller.signal);
      if (!isCurrent(attempt)) return '';
      if (typeof grade?.correct !== 'boolean' || !Array.isArray(grade.issues)
          || !grade.issues.every(issue => typeof issue === 'string')
          || typeof grade.correctedSentence !== 'string' || typeof grade.explanationVi !== 'string') {
        throw new Error('Phản hồi chấm câu không hợp lệ.');
      }
      const corrected = grade.correctedSentence.trim();
      feedback.replaceChildren(el('p', {}, el('strong', {}, grade.correct ? 'AI đánh giá câu đúng.' : 'AI nhận thấy câu cần sửa.')));
      if (grade.issues.length) feedback.append(el('ul', { lang: 'vi' }, ...grade.issues.map(issue => el('li', {}, issue))));
      if (corrected) feedback.append(el('p', {}, 'Câu gợi ý'), el('p', { lang: 'en' }, corrected));
      if (grade.explanationVi) feedback.append(el('p', { lang: 'vi' }, grade.explanationVi));
      return corrected;
    } catch (error) {
      if (isCurrent(attempt)) {
        let message = 'Chưa chấm được bằng AI. Bạn có thể tiếp tục với kết quả kiểm tra cục bộ.';
        if (error?.status === 429 && error.code === 'daily_limit') message = 'Hôm nay đã hết lượt chấm bằng AI';
        if (error?.status === 429 && error.code === 'minute_limit') message = 'Bạn vừa chấm nhiều câu. Bạn vẫn có thể tiếp tục ôn.';
        feedback.replaceChildren(el('p', {}, message));
      }
      return '';
    } finally {
      signal?.removeEventListener('abort', abort);
      if (pending === controller) pending = undefined;
    }
  }

  function showSaveOptions(attempt, sentence, corrected) {
    if (!onSave || saved) return;
    const suggestCorrection = corrected && corrected !== sentence && corrected !== previous;
    if (!suggestCorrection && sentence === previous) return;
    const saveActions = el('div', { class: 'vlib-actions' });
    const saveStatus = el('p', { class: 'vlib-status', role: 'status' });
    function saveButton(label, value) {
      return button(label, async () => {
        if (!isCurrent(attempt) || saving || saved) return;
        const question = previous ? 'Thay ví dụ hiện có bằng câu này?' : 'Lưu câu này làm ví dụ cho thẻ?';
        if (!window.confirm(`${question}\n\n${value}`)) return;
        saving = true;
        textarea.disabled = true;
        const choices = saveActions.querySelectorAll('button');
        for (const choice of choices) choice.disabled = true;
        saveStatus.textContent = 'Đang lưu ví dụ…';
        try {
          const response = await onSave(value, card);
          if (!response || response.ok === false) throw new Error('Chưa lưu được ví dụ.');
          saved = true;
          saveStatus.textContent = response === 'queued' ? 'Ví dụ đang chờ đồng bộ trên thiết bị.' : 'Đã lưu ví dụ cho thẻ.';
        } catch (error) {
          saveStatus.textContent = error.message || 'Chưa lưu được ví dụ. Bạn có thể ôn tiếp.';
        } finally {
          saving = false;
          textarea.disabled = false;
          for (const choice of choices) choice.disabled = saved;
        }
      });
    }
    if (sentence !== previous) {
      saveActions.append(saveButton(suggestCorrection ? 'Lưu câu của bạn' : 'Lưu làm ví dụ cho thẻ', sentence));
    }
    if (suggestCorrection) saveActions.append(saveButton('Lưu câu AI gợi ý', corrected));
    result.append(el('div', { class: 'vr-sentence-save' },
      el('p', {}, 'Ví dụ hiện có'),
      el('p', { lang: previous ? 'en' : 'vi' }, previous || 'Chưa có ví dụ.'), saveActions, saveStatus));
  }

  root.append(reference, form, problem, result);
  return root;
}
