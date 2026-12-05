import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  advanceVocabularyImportJob, createVocabularyImportJob, exportVocabularyCsv, exportVocabularyJson,
  loadVocabularyStarter, nextVocabularyImportBatch, parseVocabularyImport, previewVocabularyImport,
  splitVocabularyBackup,
} from '../dist/vocabulary-io.js';

test('detects comma, semicolon, and tab with or without a BOM or header', () => {
  for (const [text, part, example] of [
    ['\uFEFFword,part,meaning,example,deck\r\nagenda,n,Chương trình,"Review, approve",Văn phòng', 'n', 'Review, approve'],
    ['agenda;n;Chương trình;Review, approve;Văn phòng', 'n', 'Review, approve'],
    ['WORD\tPART\tMEANING\tEXAMPLE\tDECK\nagenda\tn\tChương trình\tReview, approve\tVăn phòng', 'n', 'Review, approve'],
  ]) {
    const parsed = parseVocabularyImport(text);
    assert.deepEqual(parsed.errors, []);
    assert.deepEqual(parsed.rows[0].value, { word: 'agenda', partOfSpeech: part, note: 'Chương trình', context: example });
    assert.equal(parsed.rows[0].decks[0].name, 'Văn phòng');
  }
});

test('keeps quoted newlines and escaped quotes and reports malformed rows by their starting line', () => {
  const parsed = parseVocabularyImport('word,part,meaning,example\r\nagenda,n,họp,"A ""plan""\r\nfor Monday"\r\n,n,invalid,example\r\nvenue,n,nơi,"unfinished');
  assert.equal(parsed.rows[0].value.context, 'A "plan"\r\nfor Monday');
  assert.deepEqual(parsed.errors.map(error => error.line), [4, 5]);
  assert.match(parsed.errors[1].message, /ngoặc kép/i);
});

test('parses optional detail cells and reports invalid detail objects', () => {
  const valid = { id: 'one', word: 'apply', partOfSpeech: 'v', note: 'ứng tuyển',
    family: [{ word: 'applicant', part: 'noun', note: 'ứng viên' }],
    prepositions: [{ prompt: 'apply ___ a job', answer: 'for', phrase: 'apply for a job', meaning: 'ứng tuyển' }],
  };
  const parsed = parseVocabularyImport(exportVocabularyCsv([valid], [], []));
  assert.deepEqual(parsed.rows[0].value.family, valid.family);
  assert.deepEqual(parsed.rows[0].value.prepositions, valid.prepositions);
  const bad = parseVocabularyImport('word,meaning,family\napply,ứng tuyển,"[{""word"":""applicant""}]"');
  assert.equal(bad.rows.length, 0);
  assert.equal(bad.errors[0].line, 2);
});

test('checks normalized exact duplicates, same-word senses, and duplicates within the file', () => {
  const source = 'word,part,meaning,example,deck\n APPLY ,V,Ứng tuyển,New example,One\napply,v,Áp dụng,,Two\napply,V,ÁP DỤNG,,Three';
  const existing = [{ id: 'saved', word: 'apply', partOfSpeech: 'v', note: 'ứng tuyển', level: 5 }];
  const preview = previewVocabularyImport(parseVocabularyImport(source), existing);
  assert.deepEqual(preview.rows.map(row => row.status), ['duplicate', 'same-headword', 'duplicate']);
  assert.equal(preview.rows[0].existingCardId, 'saved');
  assert.equal(preview.validCount, 3);
  assert.equal(preview.newCount, 1);
  assert.equal(preview.duplicateCount, 2);
  assert.equal(preview.sameHeadwordCount, 1);
  const job = createVocabularyImportJob(preview, { targetDeckIds: ['target'], resolveDeckId: deck => deck.name, fillMissing: true, today: '2026-12-31' });
  assert.equal(job.operations.length, 2);
  assert.deepEqual(job.operations[0].deckIds, ['target', 'One']);
  assert.equal(job.operations[0].cardId, 'saved');
  assert.equal(job.operations[0].fillMissing, true);
  assert.equal(job.operations[0].preserveSchedule, false);
  assert.deepEqual(job.operations[1].deckIds, ['target', 'Two', 'Three']);
  assert.equal(job.operations[1].value.level, 1);
});

test('spreads first reviews across calendar days for new cards and supports turning spread off', () => {
  const data = parseVocabularyImport('word,part,meaning\napply,v,ứng tuyển\nask,v,hỏi\nreply,v,trả lời\ncall,v,gọi');
  const existing = [{ id: 'keep-due', word: 'apply', partOfSpeech: 'v', note: 'ứng tuyển', level: 4 }];
  const preview = previewVocabularyImport(data, existing);
  const job = createVocabularyImportJob(preview, { spread: 2, today: '2026-12-31' });
  assert.deepEqual(job.operations.map(op => op.value.due), [undefined, '2026-12-31', '2026-12-31', '2027-01-01']);
  const noSpread = createVocabularyImportJob(preview, { spread: 0, today: '2026-12-31' });
  assert.ok(noSpread.operations.every(op => op.value.due === undefined));
});

test('combines aligned server matches with in-file duplicates and preserves all links', () => {
  const data = parseVocabularyImport('word,part,meaning,example,deck\napply,v,ứng tuyển,,One\napply,v,áp dụng,,Two\nAPPLY,V,ỨNG TUYỂN,,Three');
  const preview = previewVocabularyImport(data, [], [{}, { similarId: 'saved' }, { duplicateId: 'saved' }]);
  assert.deepEqual(preview.rows.map(row => row.status), ['duplicate', 'same-headword', 'duplicate']);
  assert.deepEqual(preview.rows.map(row => row.existingCardId), ['saved', undefined, 'saved']);
  assert.equal(preview.duplicateCount, 2);
  assert.deepEqual(createVocabularyImportJob(preview).operations[0].deckIds, ['one', 'three']);
});

test('keeps operation and card IDs stable after restart and advances only after a complete receipt batch', () => {
  const input = ['word,part,meaning', ...Array.from({ length: 401 }, (_, index) => `item ${index},n,mục ${index}`)].join('\n');
  const original = createVocabularyImportJob(previewVocabularyImport(parseVocabularyImport(input)));
  const first = nextVocabularyImportBatch(original);
  assert.equal(first.length, 200);
  const restarted = JSON.parse(JSON.stringify(original));
  assert.deepEqual(nextVocabularyImportBatch(restarted), first);
  const receipts = first.map(item => ({ id: item.id, status: 'saved' })).reverse();
  assert.throws(() => advanceVocabularyImportJob(restarted, receipts.slice(1)), /lô/);
  assert.throws(() => advanceVocabularyImportJob(restarted, [
    { ...receipts[0], status: 'queued' }, ...receipts.slice(1),
  ]), /lô/);
  const progressed = advanceVocabularyImportJob(restarted, receipts);
  assert.equal(progressed.offset, 200);
  const second = nextVocabularyImportBatch(JSON.parse(JSON.stringify(progressed)));
  assert.equal(second.length, 200);
  assert.equal(second[0].value.word, 'item 200');
  const final = advanceVocabularyImportJob(progressed, second.map(item => ({ id: item.id, status: 'limit' })));
  assert.equal(nextVocabularyImportBatch(final).length, 1);
  assert.equal(final.receipts[399].status, 'limit');
});

test('enforces the 5,000 row limit for CSV and JSON', () => {
  const rows = Array.from({ length: 5001 }, (_, index) => `item ${index}`);
  assert.equal(parseVocabularyImport(rows.slice(1).join('\n')).rows.length, 5000);
  assert.throws(() => parseVocabularyImport(rows.join('\n')), /5\.000/);
  assert.throws(() => parseVocabularyImport(JSON.stringify({ format: 'dicta-vocabulary', version: 1,
    cards: rows.map(word => ({ word })) })), /5\.000/);
});

test('full JSON round-trips card content, shared schedules, and multi-deck links', () => {
  const cards = [{ id: 'original', word: 'apply', note: 'ứng tuyển', context: 'Apply online.', kind: 'word',
    partOfSpeech: 'verb', source: 'lesson', lessonId: 'intro', topic: 'Tuyển dụng', level: 4, stage: 2,
    due: '2027-01-02', lastReviewed: '2026-12-31',
    family: [{ word: 'applicant', part: 'noun', note: 'ứng viên' }],
    prepositions: [{ prompt: 'apply ___ a job', answer: 'for', phrase: 'apply for a job', meaning: 'ứng tuyển' }],
  }];
  const decks = [{ id: 'hiring', name: 'Tuyển dụng', kind: 'user', sortOrder: 1 },
    { id: 'office', name: 'Văn phòng', kind: 'user', sortOrder: 2 }];
  const memberships = [{ deckId: 'office', cardId: 'original' }, { deckId: 'hiring', cardId: 'original' }];
  const json = exportVocabularyJson(cards, decks, memberships, { includeSchedule: true });
  const parsed = parseVocabularyImport(json);
  assert.deepEqual(parsed.errors, []);
  const job = createVocabularyImportJob(previewVocabularyImport(parsed), { preserveSchedule: true });
  const restored = job.operations.map(op => ({ ...op.value, id: op.cardId }));
  const links = job.operations.flatMap(op => op.deckIds.map(deckId => ({ deckId, cardId: op.cardId })));
  assert.equal(restored[0].level, 4);
  assert.equal(restored[0].id, 'original');
  assert.equal(job.operations[0].preserveSchedule, true);
  assert.equal(exportVocabularyJson(restored, parsed.decks, links, { includeSchedule: true }), json);
  assert.equal(JSON.parse(exportVocabularyJson(cards, decks, memberships)).schedules, undefined);
  const single = JSON.parse(exportVocabularyJson(cards, decks, memberships, { deckId: 'office' }));
  assert.deepEqual(single.decks.map(deck => deck.id), ['office']);
  assert.deepEqual(single.memberships.map(link => link.deckId), ['office']);
});

test('a full backup split at 5000 rows round-trips content, empty decks, multi-deck links and schedules', () => {
  const cards = Array.from({ length: 5001 }, (_, i) => ({
    id: `card-${String(i).padStart(5, '0')}`, word: `term ${i}`, note: `nghĩa ${i}`, level: 3,
    due: '2027-01-02', lastReviewed: '2026-12-29',
  }));
  cards[0].family = [];
  cards.at(-1).prepositions = [{ prompt: 'work ___ home', answer: 'from', phrase: 'work from home', meaning: 'làm việc tại nhà' }];
  const decks = [
    { id: 'office', name: 'Văn phòng', kind: 'user', sortOrder: 1 },
    { id: 'home', name: 'Tại nhà', kind: 'user', sortOrder: 2 },
    { id: 'empty', name: 'Bộ rỗng', kind: 'user', sortOrder: 3 },
  ];
  const memberships = cards.map(card => ({ cardId: card.id, deckId: 'office' }));
  memberships.push({ cardId: cards.at(-1).id, deckId: 'home' });
  const exported = exportVocabularyJson(cards, decks, memberships, { includeSchedule: true });
  const restored = splitVocabularyBackup(exported).map(parseVocabularyImport);
  assert.deepEqual(restored.map(part => part.rows.length), [5000, 1]);
  assert(restored.every(part => !part.errors.length));
  const allDecks = [...new Map(restored.flatMap(part => part.decks.map(deck => [deck.id, deck]))).values()];
  const operations = restored.flatMap(part => createVocabularyImportJob(previewVocabularyImport(part),
    { preserveSchedule: true }).operations);
  const allCards = operations.map(op => ({ id: op.cardId, ...op.value }));
  const allLinks = operations.flatMap(op => op.deckIds.map(deckId => ({ cardId: op.cardId, deckId })));
  assert(operations.every(op => op.preserveSchedule));
  assert.equal(exportVocabularyJson(allCards, allDecks, allLinks, { includeSchedule: true }), exported);
});

test('reuses an existing sense and gives a fresh card ID to a different imported sense with a colliding ID', () => {
  const existing = [{ id: 'shared', word: 'agenda', note: 'old', level: 4 }];
  const source = exportVocabularyJson([{ id: 'shared', word: 'agenda', note: 'new' }], [], []);
  const job = createVocabularyImportJob(previewVocabularyImport(parseVocabularyImport(source), existing));
  assert.notEqual(job.operations[0].cardId, 'shared');
});

test('reads Phase 1 snapshot fields and skips soft-deleted rows', () => {
  const snapshot = { format: 'dicta-vocabulary', version: 1, accountId: 'original-owner', mode: 'rows',
    cards: [{ id: 'one', headword: 'apply', meaning: 'ứng tuyển', example: 'Apply online.', part_of_speech: 'verb', lesson_id: 'old' },
      { id: 'removed', headword: 'ask', deleted_at: '2026-12-04' }],
    decks: [{ id: 'group', name: 'Tuyển dụng', kind: 'user', sort_order: 3 }],
    memberships: [{ card_id: 'one', deck_id: 'group' }, { card_id: 'removed', deck_id: 'group' }],
    schedules: [{ card_id: 'one', level: 3, legacy_stage: 2, due: '2027-01-02', last_reviewed: '2026-12-31' }],
  };
  const parsed = parseVocabularyImport(JSON.stringify(snapshot));
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows[0].value.word, 'apply');
  assert.equal(parsed.rows[0].value.lessonId, 'old');
  assert.equal(parsed.rows[0].schedule.level, 3);
  assert.equal(parsed.rows[0].decks[0].sortOrder, 3);
  assert.equal(parsed.rows.length, 1);
});

test('escapes spreadsheet formula cells, including a leading blank before the formula', () => {
  const cards = [{ id: 'one', word: '=LET(item,1,item)', partOfSpeech: '+verb', note: '-xuất', context: ' @user' }];
  const deck = { id: 'office', name: '@Văn phòng' };
  const csv = exportVocabularyCsv(cards, [deck], [{ cardId: 'one', deckId: 'office' }]);
  assert.ok(csv.includes(`"'=LET(item,1,item)",'+verb,'-xuất,' @user,'@Văn phòng`));
});

test('reads the six starter topics locally and adding them twice selects the same 26 cards', async () => {
  const asset = new URL('../dist/data/builtin/vocabulary.json', import.meta.url);
  const starter = await loadVocabularyStarter({ fetchFile: async url => {
    assert.equal(url.href, asset.href);
    return new Response(await readFile(url, 'utf8'));
  } });
  assert.equal(starter.decks.length, 6);
  assert.equal(starter.rows.length, 26);
  assert.deepEqual(starter.errors, []);
  const apply = starter.rows.find(row => row.value.word === 'apply');
  assert.equal(apply.decks[0].id, 'hiring');
  assert.equal(apply.value.prepositions.length, 2);
  const initial = createVocabularyImportJob(previewVocabularyImport(starter));
  const savedCards = initial.operations.map(op => ({ id: op.cardId, ...op.value }));
  const second = previewVocabularyImport(starter, savedCards);
  assert.equal(second.newCount, 0);
  assert.equal(second.duplicateCount, 26);
  const replay = createVocabularyImportJob(second);
  assert.deepEqual(replay.operations.map(op => [op.cardId, op.deckIds]), initial.operations.map(op => [op.cardId, op.deckIds]));
});
