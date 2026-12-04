import { dayKey, escapeHTML as e } from './core.js';
import { familyParts, levelPrompts, matchingWords, normalizeFamilyPart, prepositionPhrase, toeicDecks, vocabularyIdentity, wordDetails, wordLevel, wordType, wordTypes } from './vocabulary.js';
import { cardDetailEditorData } from './vocabulary-card-edit.js';

const typeOptions = selected => Object.entries(wordTypes).map(([value, label]) =>
  `<option value="${value}"${selected === value ? ' selected' : ''}>${label}</option>`).join('');

export function vocabularyPage(words, { tab, query, type, openDeck, limit }, icon) {
  const today = dayKey();
  const due = words.filter(word => !word.due || word.due <= today).length;
  const reviewed = words.filter(word => word.lastReviewed || word.stage > 0).length;
  return `
    <section class="vocab-hero">
      <div class="vocab-hero-content">
        <h1>Học từ vựng</h1>
        <p>Ôn từ trong bài nghe và nhớ cách dùng qua ví dụ.</p>
        <div class="vocab-study-actions">
          <button type="button" class="btn primary" data-action="vocabulary-review" aria-label="Ôn tập · ${due} thẻ đến hạn">
            ${icon('target')}Ôn tập <span class="vr-due-badge">${due}</span></button>
        </div>
      </div>
      <div class="vocab-metrics" aria-label="Thống kê từ vựng">
        <div><strong>${words.length}</strong><span>Đã lưu</span></div>
        <div><strong>${due}</strong><span>Đến hạn ôn</span></div>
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
    const { family, prepositions } = wordDetails(entry);
    return `<article class="panel vocab-card">
      <div class="vocab-card-top">
        <span class="vocab-kind">${e(familyParts[entry.partOfSpeech] || entry.partOfSpeech || wordTypes[wordType(entry)])}</span>
        <span class="vocab-date${due ? ' is-due' : ''}">${due ? 'Đến hạn ôn' : 'Ôn ' + e(entry.due.slice(8,10) + '/' + entry.due.slice(5,7))}</span>
      </div>
      <div class="vocab-level-row"><h2 lang="en">${e(entry.word)}</h2><span class="vocab-level-badge">Level ${wordLevel(entry)}/5</span></div>
      <p class="vocab-meaning">${e(String(entry.note ?? '').trim() || 'Chưa có nghĩa tiếng Việt')}</p>
      ${entry.context ? `<p class="vocab-example" lang="en">${e(entry.context)}</p>` : ''}
      ${family.length || prepositions.length ? `<details class="vocab-reference"><summary>Họ từ và giới từ</summary>${wordReference(entry)}</details>` : ''}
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
        ${count ? `<button type="button" class="btn secondary" data-action="vocabulary-review" data-review-topic="${e(deck.topic)}">Ôn tập</button>` : ''}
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

function suggestionFields(group, rows, preview, template) {
  if (!rows.length) return '';
  return `<details class="vlib-suggestions" data-vocab-suggestion-group="${group}">
    <summary>Gợi ý từ bộ mẫu</summary>
    <ul>${rows.map(row => `<li>${e(preview(row))}</li>`).join('')}</ul>
    <button type="button" class="btn secondary" data-vocab-use-suggestions="${group}">Dùng gợi ý</button>
    <template>${template}</template>
  </details>`;
}

function prepositionFormRows(entries) {
  return entries.length ? entries.map((item, sourceIndex) => vocabularyDetailRow('preposition', item, { sourceIndex })).join('')
    : vocabularyDetailRow('preposition');
}

export function vocabularyForm(entry, { word = '', context = '' } = {}) {
  const stored = entry ? cardDetailEditorData(entry) : null;
  const { family, prepositions } = stored ? { family: stored.family.rows, prepositions: stored.prepositions.rows }
    : wordDetails({ word });
  const familySuggestions = stored?.family.suggestions ?? [], prepositionSuggestions = stored?.prepositions.suggestions ?? [];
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
      ${suggestionFields('family', familySuggestions, item => `${item.word} · ${item.note}`, familyFormRows(familySuggestions))}
      <button type="button" class="btn secondary vocab-add-row" data-add-vocab-row="family">+ Thêm dòng họ từ</button>
    </fieldset>
    <fieldset class="vocab-detail-section">
      <legend>Cụm từ đi với giới từ</legend>
      <div class="vocab-detail-head vocab-preposition-row" aria-hidden="true"><span>Cụm từ + giới từ</span><span>Nghĩa tiếng Việt</span><span></span></div>
      <div id="vocab-preposition-rows" class="vocab-detail-list">${prepositionFormRows(prepositions)}</div>
      ${suggestionFields('preposition', prepositionSuggestions,
        item => [prepositionPhrase(item), item.meaning].filter(Boolean).join(' · '), prepositionFormRows(prepositionSuggestions))}
      <button type="button" class="btn secondary vocab-add-row" data-add-vocab-row="preposition">+ Thêm dòng giới từ</button>
    </fieldset>
    <p id="vocab-form-error" class="vocab-form-error" role="alert"></p>
    <div class="modal-footer"><button type="button" class="btn secondary" data-action="close-modal">Hủy</button>
      <button type="submit" class="btn primary">Lưu từ</button></div>
  </form>`;
}

function wordReference(entry) {
  const { family, prepositions } = wordDetails(entry);
  return `<div class="vocab-reference-body">
    ${family.length ? `<section><h3>Họ từ</h3><ul>${family.map(item =>
      `<li><b lang="en">${e(item.word)}</b> <small>${e(item.part)}</small><span>${e(item.note)}</span></li>`).join('')}</ul></section>` : ''}
    ${prepositions.length ? `<section><h3>Mẫu dùng giới từ</h3><ul>${prepositions.map(item => {
      const phrase = prepositionPhrase(item);
      const example = item.prompt.replace('___', () => item.answer);
      return `<li><b lang="en">${e(phrase)}</b>${item.meaning ? `<span>${e(item.meaning)}</span>` : ''}
        ${phrase !== example ? `<span class="vocab-example" lang="en">${e(example)}</span>` : ''}</li>`;
    }).join('')}</ul></section>` : ''}
  </div>`;
}
