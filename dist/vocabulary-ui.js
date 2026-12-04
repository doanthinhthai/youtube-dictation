import { dayKey, escapeHTML as e } from './core.js';
import { familyParts, levelPrompts, matchingWords, normalizeFamilyPart, prepositionPhrase, reviewQueue, toeicDecks, vocabularyIdentity, wordDetails, wordLevel, wordType, wordTypes } from './vocabulary.js';

const typeOptions = selected => Object.entries(wordTypes).map(([value, label]) =>
  `<option value="${value}"${selected === value ? ' selected' : ''}>${label}</option>`).join('');

function reviewButton(mode, count, title, icon) {
  return `<button type="button" class="btn ${mode === 'level' ? 'primary' : 'secondary'}"
    data-review-mode="${mode}"${count ? '' : ' disabled'}>${icon(mode === 'level' ? 'target' : mode === 'flashcard' ? 'book' : 'edit')}${title} <span>${count}</span></button>`;
}

export function vocabularyPage(words, { tab, query, type, openDeck, limit }, icon) {
  const due = reviewQueue(words, 'level').length;
  const flashcards = reviewQueue(words, 'flashcard').length;
  const ready = words.filter(entry => levelPrompts(entry).length).length;
  const spelling = reviewQueue(words, 'spelling').length;
  const reviewed = words.filter(word => word.lastReviewed || word.stage > 0).length;
  return `
    <section class="vocab-hero">
      <div class="vocab-hero-content">
        <h1>Học từ vựng</h1>
        <p>Ôn từ trong bài nghe và nhớ cách dùng qua ví dụ.</p>
        <div class="vocab-study-actions">
          ${reviewButton('level', due, 'Luyện theo level', icon)}
          ${reviewButton('flashcard', flashcards, 'Lật thẻ', icon)}
          ${reviewButton('spelling', spelling, 'Gõ từ tiếng Anh', icon)}
        </div>
        <p class="vocab-study-hint">Làm đúng từ chính, họ từ và giới từ để lên level.</p>
        ${words.length > ready ? '<p class="vocab-study-hint">Từ thiếu nghĩa, họ từ hoặc giới từ vẫn có thể ôn nhanh. Bổ sung dữ liệu trong Sổ tay để luyện theo level.</p>' : ''}
      </div>
      <div class="vocab-metrics" aria-label="Thống kê từ vựng">
        <div><strong>${words.length}</strong><span>Đã lưu</span></div>
        <div><strong>${due}</strong><span>Đến hạn lên level</span></div>
        <div><strong>${reviewed}</strong><span>Đã ôn</span></div>
      </div>
    </section>
    <section class="vocab-library" aria-label="Kho từ vựng">
      <div class="vocab-toolbar">
        <div class="vocab-tabs" role="group" aria-label="Chọn kho từ">
          <button class="chip" data-vocab-tab="notebook" aria-pressed="${tab === 'notebook'}">Sổ tay của tôi</button>
          <button class="chip" data-vocab-tab="decks" aria-pressed="${tab === 'decks'}">Bộ từ TOEIC</button>
        </div>
        <button class="btn secondary" data-action="new-word">${icon('plus')}Thêm từ</button>
      </div>
      ${tab === 'decks' ? vocabularyDecks(words, openDeck, icon) : `
        <div class="vocab-filters">
          <label class="search">${icon('search')}<input id="vocab-query" type="search" aria-label="Tìm từ vựng" placeholder="Tìm từ, nghĩa hoặc ví dụ…" value="${e(query)}"></label>
          <select id="vocab-type" class="filter-select" aria-label="Loại từ">
            <option value="all"${type === 'all' ? ' selected' : ''}>Tất cả loại từ</option>
            ${typeOptions(type)}
          </select>
        </div>
        <div class="vocab-grid" id="vocab-notebook">${notebookEntries(words, query, type, icon, limit)}</div>`}
    </section>`;
}

export function notebookEntries(words, query, type, icon, limit = 80) {
  const entries = matchingWords(words, query, type);
  if (!entries.length) return words.length
    ? '<div class="empty vocab-empty"><h2>Chưa tìm thấy từ</h2><p>Thử từ khóa hoặc loại từ khác.</p></div>'
    : `<div class="empty vocab-empty">${icon('book')}<h2>Sổ tay chưa có từ</h2><p>Thêm từ của bạn hoặc chọn một bộ từ TOEIC để bắt đầu.</p><button class="btn primary" data-vocab-tab="decks">Xem bộ từ TOEIC</button></div>`;

  const today = dayKey();
  return entries.slice(0, limit).map(entry => {
    const due = !entry.due || entry.due <= today;
    const ready = levelPrompts(entry).length > 0;
    return `<article class="panel vocab-card">
      <div class="vocab-card-top">
        <span class="vocab-kind">${e(familyParts[entry.partOfSpeech] || entry.partOfSpeech || wordTypes[wordType(entry)])}</span>
        <span class="vocab-date${due ? ' is-due' : ''}">${due ? 'Đến hạn ôn' : 'Ôn ' + e(entry.due.slice(8,10) + '/' + entry.due.slice(5,7))}</span>
      </div>
      <div class="vocab-level-row"><h2 lang="en">${e(entry.word)}</h2><span class="vocab-level-badge">Level ${wordLevel(entry)}/5</span></div>
      <p class="vocab-meaning">${e(String(entry.note ?? '').trim() || 'Chưa có nghĩa tiếng Việt')}</p>
      ${entry.context ? `<p class="vocab-example" lang="en">${e(entry.context)}</p>` : ''}
      ${ready ? `<details class="vocab-reference"><summary>Họ từ và giới từ</summary>${wordReference(entry)}</details>`
        : '<p class="vocab-incomplete">Cần bổ sung dữ liệu để luyện theo level.</p>'}
      <div class="vocab-card-footer">
        ${entry.lessonId ? `<button class="text-btn" data-lesson="${e(entry.lessonId)}">Bài nghe gốc</button>`
          : entry.topic ? `<span>${e(entry.topic)}</span>` : ''}
        <div class="vocab-card-actions">
          <button class="icon-btn" data-edit-word="${e(entry.id)}" aria-label="Sửa ${e(entry.word)}" title="Sửa từ">${icon('edit')}</button>
          <button class="icon-btn" data-delete-word="${e(entry.id)}" aria-label="Xóa ${e(entry.word)}" title="Xóa từ">${icon('trash')}</button>
        </div>
      </div>
    </article>`;
  }).join('') + (entries.length > limit
    ? '<button class="btn secondary vocab-empty" data-action="more-vocabulary">Xem thêm từ</button>' : '');
}

function vocabularyDecks(words, openDeck, icon) {
  const saved = new Set(words.map(vocabularyIdentity));
  return `<div class="vocab-decks">${toeicDecks.map(deck => {
    const count = deck.entries.filter(entry => saved.has(vocabularyIdentity(entry))).length;
    return `<details class="panel vocab-deck" id="vocab-deck-${deck.id}"${openDeck === deck.id ? ' open' : ''}>
      <summary>
        <div class="vocab-deck-icon">${icon('book')}</div>
        <div class="vocab-deck-title"><h2>${deck.topic}</h2><p>${count} / ${deck.entries.length} đã thêm</p></div>
        <span class="vocab-chevron" aria-hidden="true"></span>
      </summary>
      <div class="vocab-deck-body">
        <button class="btn primary" data-vocab-deck="${deck.id}"${count === deck.entries.length ? ' disabled' : ''}>${icon('plus')}Thêm cả bộ</button>
        <ul>${deck.entries.map((entry, index) => {
          const added = saved.has(vocabularyIdentity(entry));
          return `<li>
            <div><strong lang="en">${e(entry.word)}</strong><p>${e(entry.note)}</p><p class="vocab-example" lang="en">${e(entry.context)}</p>${levelPrompts(entry).length ? '<span class="vocab-deck-ready">Có bài luyện level</span>' : ''}</div>
            <button class="btn secondary tiny" data-vocab-deck="${deck.id}" data-vocab-entry="${index}"
              aria-label="${added ? 'Đã thêm' : 'Thêm'} ${e(entry.word)}"${added ? ' disabled' : ''}>${added ? 'Đã thêm' : 'Thêm'}</button>
          </li>`;
        }).join('')}</ul>
      </div>
    </details>`;
  }).join('')}</div>`;
}


const defaultFamilyParts = ['verb', 'noun', 'adjective', 'adverb'];

export function vocabularyDetailRow(group, entry = {}, { fixed = false, sourceIndex = '' } = {}) {
  const remove = '<button type="button" class="icon-btn vocab-remove-row" data-remove-vocab-row aria-label="Xóa dòng" title="Xóa dòng">×</button>';
  if (group === 'preposition') {
    return `<div class="vocab-detail-row vocab-preposition-row" data-vocab-row="preposition" data-source-index="${e(sourceIndex)}">
      <input type="text" name="preposition-phrase" aria-label="Cụm từ + giới từ" placeholder="VD: apply for" maxlength="220" value="${e(entry.prompt ? prepositionPhrase(entry) : '')}">
      <input type="text" name="preposition-meaning" aria-label="Nghĩa cụm giới từ" placeholder="VD: Ứng tuyển vào" maxlength="500" value="${e(entry.meaning)}">
      ${remove}
    </div>`;
  }

  const part = normalizeFamilyPart(entry.part);
  const partLabel = familyParts[part] || part;
  const options = Object.entries(familyParts);
  if (part && !Object.hasOwn(familyParts, part)) options.push([part, partLabel]);
  return `<div class="vocab-detail-row vocab-family-row" data-vocab-row="family">
    ${fixed ? `<span class="vocab-family-part" title="${part}">${partLabel}</span><input type="hidden" name="family-part" value="${part}">`
      : `<select name="family-part" aria-label="Từ loại họ từ">
        <option value="">Chọn</option>
        ${options.map(([value, name]) => `<option value="${e(value)}"${value === part ? ' selected' : ''}>${e(name)}</option>`).join('')}
      </select>`}
    <input type="text" name="family-word" aria-label="Từ trong họ từ${fixed ? ' · ' + partLabel : ''}" placeholder="Từ tiếng Anh" maxlength="150" value="${e(entry.word)}">
    <input type="text" name="family-note" aria-label="Nghĩa họ từ${fixed ? ' · ' + partLabel : ''}" placeholder="Nghĩa tiếng Việt" maxlength="500" value="${e(entry.note)}">
    ${fixed ? '<span aria-hidden="true"></span>' : remove}
  </div>`;
}

function familyFormRows(family) {
  const remaining = [...family];
  const fixedRows = defaultFamilyParts.map(part => {
    const index = remaining.findIndex(entry => normalizeFamilyPart(entry.part) === part);
    const entry = index === -1 ? { part } : { ...remaining.splice(index, 1)[0], part };
    return vocabularyDetailRow('family', entry, { fixed: true });
  });
  return fixedRows.join('') + remaining.map(entry => vocabularyDetailRow('family', entry)).join('');
}

export function vocabularyForm(entry, { word = '', context = '' } = {}) {
  const { family, prepositions } = wordDetails(entry ?? { word });
  return `<form id="word-form" data-word-id="${e(entry?.id)}" data-detail-word="${e(entry?.word ?? word)}">
    <div class="field"><label for="new-word">Từ hoặc cụm từ tiếng Anh</label>
      <input id="new-word" required maxlength="80" value="${e(entry?.word ?? word)}"></div>
    <div class="field"><label for="new-note">Nghĩa tiếng Việt</label>
      <input id="new-note" maxlength="300" value="${e(entry?.note)}"></div>
    <div class="field"><label for="new-kind">Dạng từ</label><select id="new-kind">
      <option value="">Tự chọn từ đơn hoặc cụm từ</option>${typeOptions(entry?.kind)}
    </select></div>
    <div class="field"><label for="new-part">Từ loại</label><select id="new-part">
      <option value="">Chưa chọn</option>
      ${Object.entries(familyParts).map(([part, short]) =>
        `<option value="${part}"${part === entry?.partOfSpeech ? ' selected' : ''}>${part} (${short})</option>`).join('')}
    </select></div>
    <div class="field"><label for="new-context">Ví dụ tiếng Anh</label>
      <textarea id="new-context" rows="2" maxlength="500">${e(entry?.context ?? context)}</textarea></div>

    <fieldset class="vocab-detail-section">
      <legend>Họ từ</legend>
      <div class="vocab-detail-head vocab-family-row" aria-hidden="true"><span>Từ loại</span><span>Từ</span><span>Nghĩa</span><span></span></div>
      <div id="vocab-family-rows" class="vocab-detail-list">${familyFormRows(family)}</div>
      <button type="button" class="btn secondary vocab-add-row" data-add-vocab-row="family">+ Thêm dòng họ từ</button>
    </fieldset>
    <fieldset class="vocab-detail-section">
      <legend>Cụm từ đi với giới từ</legend>
      <div class="vocab-detail-head vocab-preposition-row" aria-hidden="true"><span>Cụm từ + giới từ</span><span>Nghĩa tiếng Việt</span><span></span></div>
      <div id="vocab-preposition-rows" class="vocab-detail-list">${prepositions.length
        ? prepositions.map((entry, sourceIndex) => vocabularyDetailRow('preposition', entry, { sourceIndex })).join('')
        : vocabularyDetailRow('preposition')}</div>
      <button type="button" class="btn secondary vocab-add-row" data-add-vocab-row="preposition">+ Thêm dòng giới từ</button>
    </fieldset>
    <p id="vocab-form-error" class="vocab-form-error" role="alert"></p>
    <div class="modal-footer"><button type="button" class="btn secondary" data-action="close-modal">Hủy</button>
      <button type="submit" class="btn primary">Lưu từ</button></div>
  </form>`;
}

export function vocabularyStudyCard(entry, session) {
  const position = session.index + 1;
  const total = session.ids.length;
  const header = `<div class="vocab-review-progress"><span>Thẻ ${position} / ${total}</span>
    <progress value="${session.index + Number(session.result !== null)}" max="${total}" aria-label="Tiến độ lượt ôn"></progress></div>`;
  if (session.mode === 'flashcard') {
    return `<div class="vocab-review">${header}
      <p class="vocab-review-prompt">Bạn nhớ nghĩa của từ này không?</p>
      <h3 lang="en">${e(entry.word)}</h3>
      ${entry.context ? `<p class="vocab-example" lang="en">${e(entry.context)}</p>` : ''}
      ${session.revealed ? `<div class="vocab-answer"><p>${e(String(entry.note ?? '').trim() || 'Bạn có thể thêm nghĩa trong sổ tay.')}</p></div>
        <div class="vocab-review-actions"><button class="btn secondary" data-word-grade="again">Cần ôn lại</button>
          <button class="btn primary" data-word-grade="known">Đã nhớ</button></div>`
        : '<button class="btn primary" data-action="flip-word">Xem nghĩa</button>'}
    </div>`;
  }

  return `<div class="vocab-review">${header}
    <p class="vocab-review-prompt">Gõ từ tiếng Anh tương ứng</p>
    <h3>${e(entry.note)}</h3>
    ${session.result === null ? `<form id="vocab-spelling" class="vocab-spelling-form">
      <label class="field" for="vocab-answer">Đáp án của bạn
        <input id="vocab-answer" required maxlength="180" lang="en" spellcheck="false" autocomplete="off" autocapitalize="off"></label>
      <div class="vocab-review-actions">
        <button type="button" class="btn secondary" data-action="skip-spelling">Xem đáp án</button>
        <button type="submit" class="btn primary">Kiểm tra</button>
      </div></form>` : `
      <div class="vocab-answer ${session.result ? 'is-correct' : 'needs-review'}" role="status">
        <span>${session.result ? 'Chính xác' : 'Cần ôn lại'}</span>
        <p lang="en"><strong>${e(entry.word)}</strong></p>
        ${!session.result && session.typed ? `<p>Bạn viết <span lang="en">${e(session.typed)}</span></p>` : ''}
        ${entry.context ? `<p class="vocab-example" lang="en">${e(entry.context)}</p>` : ''}
      </div>
      <button class="btn primary" id="vocab-next" data-action="next-word">${position === total ? 'Xem kết quả' : 'Thẻ tiếp theo'}</button>`}
  </div>`;
}

export function vocabularySummary(session) {
  return `<div class="vocab-review">
    <p>${session.mode === 'level' ? 'Đã kiểm tra đủ ba phần' : 'Đã ôn nhanh'} trên ${session.ids.length} thẻ.</p>
    <div class="vocab-result-stats"><div><strong>${session.correct}</strong><span>Đã nhớ</span></div>
      <div><strong>${session.wrong}</strong><span>Cần ôn lại</span></div></div>
    <div class="vocab-review-actions">
      <button class="btn ${session.wrong ? 'secondary' : 'primary'}" data-action="close-modal">Về sổ tay</button>
      ${session.wrong ? `<button class="btn primary" data-review-mode="${session.mode}" data-retry-missed>Ôn lại thẻ chưa nhớ</button>` : ''}
    </div>
  </div>`;
}

const groupLabels = { word: 'Từ chính', family: 'Họ từ', preposition: 'Giới từ' };

function wordReference(entry) {
  const { family, prepositions } = wordDetails(entry);
  return `<div class="vocab-reference-body">
    <section><h3>Họ từ</h3><ul>${family.map(item =>
      `<li><b lang="en">${e(item.word)}</b> <small>${e(item.part)}</small><span>${e(item.note)}</span></li>`).join('')}</ul></section>
    <section><h3>Mẫu dùng giới từ</h3><ul>${prepositions.map(item => {
      const phrase = prepositionPhrase(item);
      const example = item.prompt.replace('___', () => item.answer);
      return `<li><b lang="en">${e(phrase)}</b>${item.meaning ? `<span>${e(item.meaning)}</span>` : ''}
        ${phrase !== example ? `<span class="vocab-example" lang="en">${e(example)}</span>` : ''}</li>`;
    }).join('')}</ul></section>
  </div>`;
}

export function vocabularyLevelCard(entry, session) {
  const level = session.levelResult?.previousLevel ?? wordLevel(entry);
  const step = `<div class="vocab-level-step"><span>Thẻ ${session.index + 1} / ${session.ids.length}</span><span class="vocab-level-badge">Level ${level}/5</span></div>`;
  if (session.levelResult) {
    const { passed, checks } = session.levelResult;
    return `<div class="vocab-level-quiz">${step}
      <p role="status" class="vocab-answer ${passed ? 'is-correct' : 'needs-review'}">${passed
        ? level === 5 ? 'Đã đạt cả ba phần. Từ tiếp tục ở Level 5.' : 'Đã đạt cả ba phần và lên Level ' + (level + 1) + '.'
        : 'Giữ Level ' + level + '. Từ này vẫn đến hạn ôn hôm nay.'}</p>
      ${passed ? `<p class="vocab-next-date">Ôn tiếp ngày ${e(entry.due.slice(8,10) + '/' + entry.due.slice(5,7))}.</p>` : ''}
      <ol class="vocab-check-list">${checks.map(check => `<li>
        <div><strong>${groupLabels[check.group]}</strong> <span>${check.correct ? 'Đúng' : 'Cần ôn lại'}</span></div>
        <p>${e(check.question)}<br><b lang="en">${e(check.answer)}</b></p>
        ${!check.correct && check.typed ? `<p>Bạn viết <span lang="en">${e(check.typed)}</span></p>` : ''}
      </li>`).join('')}</ol>
      <button class="btn primary" id="vocab-level-next" data-action="next-word">${session.index + 1 === session.ids.length ? 'Xem kết quả' : 'Thẻ tiếp theo'}</button>
    </div>`;
  }
  if (level === 1 && !entry.lastReviewed && !session.prepared) {
    return `<div class="vocab-level-quiz">${step}<h3 lang="en">${e(entry.word)}</h3><p>${e(entry.note)}</p>
      ${entry.context ? `<p class="vocab-example" lang="en">${e(entry.context)}</p>` : ''}
      ${wordReference(entry)}
      <button class="btn primary" id="vocab-level-start" data-action="start-level-check">Bắt đầu kiểm tra</button>
    </div>`;
  }

  return `<div class="vocab-level-quiz">${step}
    <form id="vocab-level-form">
      ${levelPrompts(entry).map((question, index) => `
        <div class="field"><label for="level-answer-${index}">${index + 1}. ${groupLabels[question.group]}${question.part ? ' · ' + e(question.part) : ''}</label>
          <div class="vocab-question" id="level-question-${index}"${question.group === 'preposition' ? ' lang="en"' : ''}>${e(question.question)}</div>
          ${question.meaning ? `<small class="vocab-preposition-clue" id="level-meaning-${index}">${e(question.meaning)}</small>` : ''}
          <input id="level-answer-${index}" name="level-answer" aria-describedby="level-question-${index}${question.meaning ? ' level-meaning-' + index : ''}" required maxlength="180"
            lang="en" autocomplete="off" autocapitalize="off" spellcheck="false"></div>`).join('')}
      <button class="btn primary" type="submit">Kiểm tra cả ba phần</button>
    </form>
  </div>`;
}
