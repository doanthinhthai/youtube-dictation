import { dayKey, tokens } from './core.js';

import { toeicDetails } from './vocabulary-details.js';

const intervals = [3, 7, 14, 30, 30];
export const guestVocabularyCardLimit = 150;
const guestVocabularyByteLimit = 1024 * 1024;

export function assertGuestVocabularyLimit(previous, next) {
  const activeCount = words => words.filter(card => !card.deletedAt).length;
  const previousCount = activeCount(previous);
  const nextCount = activeCount(next);
  if (nextCount > guestVocabularyCardLimit && nextCount > previousCount) {
    throw new Error(`Sổ tay khách chứa tối đa ${guestVocabularyCardLimit} thẻ. Hãy đăng nhập để lưu thêm thẻ.`);
  }
  if (nextCount < previousCount) return;
  const encoder = new TextEncoder();
  const nextBytes = encoder.encode(JSON.stringify(next)).byteLength;
  if (nextBytes > guestVocabularyByteLimit && nextBytes > encoder.encode(JSON.stringify(previous)).byteLength) {
    throw new Error('Sổ tay khách đã gần đầy. Hãy đăng nhập để lưu thêm.');
  }
}

export function wordKey(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
}


export function wordLevel(entry) {
  return Math.min(intervals.length, Math.max(1, Math.floor(Number(entry.level ?? entry.stage)) || 1));
}

export function wordDetails(entry) {
  const starter = toeicDetails.get(wordKey(entry.word));
  return {
    family: entry.family ?? starter?.family ?? [],
    prepositions: (entry.prepositions ?? starter?.prepositions ?? []).map(item => {
      if (item.phrase && item.meaning) return item;
      const sample = starter?.prepositions.find(pattern => pattern.prompt === item.prompt && pattern.answer === item.answer);
      return sample ? { ...sample, ...item } : item;
    }),
  };
}

export function levelPrompts(entry, { partial = false } = {}) {
  const { family, prepositions } = wordDetails(entry);
  if (!String(entry.note ?? '').trim() || !tokens(entry.word).length || (!partial && (!family.length || !prepositions.length))) return [];
  return [
    { group: 'word', question: entry.note, answer: entry.word },
    ...family.map(item => ({ group: 'family', question: item.note, part: item.part, answer: item.word })),
    ...prepositions.map(item => ({ group: 'preposition', question: item.prompt, answer: item.answer, meaning: item.meaning })),
  ];
}

export function reviewQueue(words, mode, today = dayKey()) {
  return words.filter(word => {
    if (word.due && word.due > today) return false;
    if (mode === 'level') return levelPrompts(word).length > 0;
    if (mode === 'spelling') return String(word.note ?? '').trim() && tokens(word.word).length > 0;
    return true;
  }).map(word => word.id);
}

export function gradeLevelReview(entry, answers, date = new Date(), options) {
  const prompts = levelPrompts(entry, options);
  if (!prompts.length) return null;
  const checks = prompts.map((prompt, index) => ({
    ...prompt,
    typed: answers[index] ?? '',
    correct: spellingMatches(prompt.answer, answers[index] ?? ''),
  }));
  const passed = checks.every(check => check.correct);
  const level = wordLevel(entry);
  const due = new Date(date);
  if (passed) due.setDate(due.getDate() + intervals[level - 1]);
  return {
    passed, checks,
    word: { ...entry, level: Math.min(level + Number(passed), intervals.length), due: dayKey(due), lastReviewed: dayKey(date) },
  };
}


export const familyParts = {
  verb: 'v', noun: 'n', adjective: 'adj', adverb: 'adv',
  pronoun: 'pron', preposition: 'prep', conjunction: 'conj',
  determiner: 'det', interjection: 'int', phrase: 'phrase',
};
const fullParts = new Map(Object.entries(familyParts).map(([name, abbreviation]) => [abbreviation, name]));

export function normalizeFamilyPart(part) {
  const name = String(part ?? '').trim().toLowerCase().replace(/\.$/, '');
  return fullParts.get(name) ?? name;
}

export function prepositionPhrase(pattern) {
  return pattern.phrase || pattern.prompt.replace('___', () => pattern.answer);
}

const commonPrepositions = new Set('about above across after against along among around as at before behind below beneath beside between beyond by concerning despite during except for from in inside into like near of off on onto opposite outside over past per regarding since through throughout till to toward towards under underneath until upon via with within without'.split(' '));

function maskPreposition(phrase, headword) {
  const components = [...phrase.matchAll(/[a-z]+/gi)];
  const words = components.map(component => component[0].toLowerCase());
  const head = String(headword ?? '').toLowerCase().match(/[a-z]+/g) ?? [];
  const start = head.length ? words.findIndex((_, index) => head.every((word, offset) => words[index + offset] === word)) : -1;
  const first = start === -1 ? 1 : start + head.length;
  const index = words.findIndex((word, position) => position >= first && commonPrepositions.has(word));
  const position = index >= 0 ? index : words.findLastIndex(word => commonPrepositions.has(word));
  if (words.length < 2 || position < 0) return null;
  const offset = components[position].index;
  const answer = words[position];
  return { prompt: phrase.slice(0, offset) + '___' + phrase.slice(offset + answer.length), answer };
}

export function parseWordDetails(familyRows, prepositionRows, { headword, previousPrepositions = [] } = {}) {
  const family = [];
  for (const row of familyRows) {
    const word = row.word.trim();
    const note = row.note.trim();
    if (!word && !note) continue;
    const part = normalizeFamilyPart(row.part);
    if (!tokens(word).length || !part || !note) throw new Error('Điền từ loại, từ tiếng Anh và nghĩa ở mỗi dòng họ từ đã dùng.');
    family.push({ word, part, note });
  }

  const prepositions = [];
  for (const row of prepositionRows) {
    const phrase = row.phrase.trim();
    const meaning = row.meaning.trim();
    if (!phrase && !meaning) continue;
    const original = previousPrepositions[row.sourceIndex];
    if (original && phrase === prepositionPhrase(original)) {
      if (!meaning && original.meaning) throw new Error('Điền nghĩa tiếng Việt cho cụm giới từ.');
      prepositions.push(meaning === (original.meaning ?? '') ? original : { ...original, phrase, meaning });
      continue;
    }
    if (!phrase || !meaning) throw new Error('Điền cả cụm giới từ và nghĩa tiếng Việt.');
    const masked = maskPreposition(phrase, headword);
    if (!masked) throw new Error('Nhập một cụm có giới từ, ví dụ apply for hoặc apply to a company.');
    prepositions.push({ phrase, meaning, ...masked });
  }
  if (family.length > 8 || prepositions.length > 8) throw new Error('Mỗi từ hỗ trợ tối đa 8 mục họ từ và 8 mẫu giới từ.');
  return { family, prepositions };
}

export function spellingMatches(expected, typed) {
  const answer = tokens(expected).join(' ');
  return Boolean(answer) && answer === tokens(typed).join(' ');
}

export const wordTypes = {
  word: 'Từ đơn',
  phrase: 'Cụm từ',
  collocation: 'Collocation',
  phrasal: 'Phrasal verb',
};

export function wordType(entry) {
  if (Object.hasOwn(wordTypes, entry.kind)) return entry.kind;
  return wordKey(entry.word).includes(' ') ? 'phrase' : 'word';
}

export function vocabularyIdentity(entry) {
  return JSON.stringify([wordKey(entry.word), wordKey(entry.partOfSpeech || wordType(entry)), wordKey(entry.note)]);
}

export const toeicDecks = [
  { id: 'office', topic: 'Văn phòng', entries: [
    ['meet a deadline', 'Hoàn thành đúng hạn', 'We may need another designer to meet the deadline.', 'collocation'],
    ['agenda', 'Chương trình cuộc họp', 'The budget update is the first item on the agenda.', 'word'],
    ['bring forward', 'Dời lịch lên sớm hơn', 'Could we bring forward the review to Tuesday?', 'phrasal'],
    ['approve', 'Phê duyệt hoặc tán thành', 'The manager needs to approve the final proposal.', 'word'],
    ['take minutes', 'Ghi biên bản cuộc họp', 'Maya will take minutes during the board meeting.', 'collocation'],
  ]},
  { id: 'travel', topic: 'Sân bay & công tác', entries: [
    ['connecting flight', 'Chuyến bay nối chuyến', 'Passengers with a connecting flight should check the new gate number.', 'collocation'],
    ['boarding pass', 'Thẻ lên máy bay', 'Please have your boarding pass ready before you reach the gate.', 'phrase'],
    ['check in', 'Làm thủ tục nhận phòng hoặc lên chuyến bay', 'You can check in online up to two hours before departure.', 'phrasal'],
    ['itinerary', 'Lịch trình chuyến đi', 'Your updated itinerary includes a stop in Singapore.', 'word'],
  ]},
  { id: 'hiring', topic: 'Tuyển dụng', entries: [
    ['apply', 'Nộp đơn, ứng tuyển', 'You can apply for the position online.', 'word'],
    ['shortlist', 'Danh sách ứng viên được chọn vào vòng tiếp theo', 'The recruiter sent the shortlist to the department manager.', 'word'],
    ['job opening', 'Vị trí đang tuyển', 'The company posted a job opening for a lab technician.', 'collocation'],
    ['carry out', 'Tiến hành, thực hiện', 'A panel will carry out the final round of interviews.', 'phrasal'],
    ['probationary period', 'Thời gian thử việc', 'The first three months are a probationary period.', 'phrase'],
  ]},
  { id: 'logistics', topic: 'Vận chuyển', entries: [
    ['lead time', 'Thời gian từ khi đặt đến khi giao hàng', 'The new supplier offers a shorter lead time.', 'phrase'],
    ['back order', 'Đơn hàng chờ bổ sung hàng', 'Items on back order are shipped as soon as they arrive.', 'phrase'],
    ['run out of', 'Hết, dùng hết', 'We could run out of boxes before the next delivery.', 'phrasal'],
    ['track a shipment', 'Theo dõi một lô hàng', 'Use the reference number to track the shipment.', 'collocation'],
  ]},
  { id: 'service', topic: 'Khách sạn & nhà hàng', entries: [
    ['complimentary', 'Miễn phí, tặng kèm', 'All rooms come with complimentary breakfast.', 'word'],
    ['make a reservation', 'Đặt chỗ', 'I would like to make a reservation for a party of six.', 'collocation'],
    ['check out', 'Làm thủ tục trả phòng', 'Guests can check out at the desk or through the app.', 'phrasal'],
    ['service charge', 'Phí phục vụ', 'A ten percent service charge is included in the bill.', 'phrase'],
  ]},
  { id: 'retail', topic: 'Mua sắm & thanh toán', entries: [
    ['issue a refund', 'Hoàn tiền', 'The store can issue a refund within five business days.', 'collocation'],
    ['proof of purchase', 'Bằng chứng mua hàng, như hóa đơn', 'Bring proof of purchase if you wish to return the item.', 'phrase'],
    ['mark down', 'Giảm giá bán', 'The shop will mark down the display models next week.', 'phrasal'],
    ['reimburse', 'Hoàn lại khoản tiền đã chi', 'We will reimburse you for reasonable travel expenses.', 'word'],
  ]},
].map(deck => ({
  ...deck,
  entries: deck.entries.map(([word, note, context, kind]) => ({ word, note, context, kind, topic: deck.topic, source: 'toeic', ...toeicDetails.get(word) })),
}));

export function newDeckWords(deck, savedWords, { bySense = false } = {}) {
  const identity = bySense ? vocabularyIdentity : entry => wordKey(entry.word);
  const saved = new Set(savedWords.filter(entry => !entry.deletedAt).map(identity));
  return deck.entries.filter(entry => !saved.has(identity(entry)));
}

const searchable = value => String(value ?? '').normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();

export function matchingWords(entries, query, type) {
  const needle = searchable(query);
  return entries.filter(entry =>
    (type === 'all' || wordType(entry) === type) &&
    (!needle || [entry.word, entry.note, entry.context, entry.topic].some(value => searchable(value).includes(needle))));
}
