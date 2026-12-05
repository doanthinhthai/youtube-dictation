begin;
insert into auth.users(id) values
 ('11150000-0000-4000-8000-000000000001'), ('11150000-0000-4000-8000-000000000002'),
 ('11150000-0000-4000-8000-000000000003'), ('11150000-0000-4000-8000-000000000004');
insert into public.dicta_online_state(user_id,value) values
 ('11150000-0000-4000-8000-000000000001','{"words":[{"id":"a-old","word":"Apply","note":"Ứng tuyển","topic":"Legacy","level":3,"due":"2030-01-02"}]}');
select public.dicta_vocab_migrate('11150000-0000-4000-8000-000000000001');
select public.dicta_vocab_migrate('11150000-0000-4000-8000-000000000002');
select public.dicta_vocab_migrate('11150000-0000-4000-8000-000000000003');

set local role authenticated;
select set_config('request.jwt.claim.sub','11150000-0000-4000-8000-000000000001',true);
do $$
declare
  a uuid := '11151000-0000-4000-8000-000000000001';
  b uuid := '11151000-0000-4000-8000-000000000002';
  fallback uuid;
  deck_info jsonb;
  result jsonb;
  page jsonb;
  next_page jsonb;
  duplicate_import jsonb;
  deck_removal jsonb;
  imported jsonb;
  first_row jsonb;
  create_old jsonb;
  guest_import jsonb;
begin
  select id into strict fallback from public.dicta_decks where kind='system';
  if public.dicta_vocab_library_context('2030-01-01')->>'dueCount' is distinct from '0' then
    raise exception 'Due totals must use the supplied local day';
  end if;
  deck_info := public.dicta_vocab_library_context('2030-01-02')->'decks'->1;
  if deck_info->>'name' is distinct from 'Legacy' or deck_info->>'dueCount' is distinct from '1'
    or deck_info->'levels' is distinct from '[0,0,1,0,0]'::jsonb then
    raise exception 'Wrong Phase 1 deck counts: %', deck_info;
  end if;

  result := public.dicta_vocab_library_apply(jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-create','deckId',a,'value','{"name":" Practice ","sortOrder":2}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-create','deckId',b,'value','{"name":"Secondary","sortOrder":1}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-create','deckId',gen_random_uuid(),'value','{"name":"PRACTICE"}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-create','deckId',gen_random_uuid(),'value','{"name":"CHƯA PHÂN LOẠI"}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-create','deckId',gen_random_uuid(),'value',jsonb_build_object('name',repeat('a',61))),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-edit','deckId',fallback,'version',1,'value','{"name":"Other"}'::jsonb)
  ));
  if result->0->>'status' is distinct from 'saved' or result->1->>'status' is distinct from 'saved'
    or result->2->>'status' is distinct from 'duplicate' or result->3->>'status' is distinct from 'duplicate'
    or result->4->>'status' is distinct from 'invalid' or result->5->>'status' is distinct from 'conflict'
    then raise exception 'Deck names / protected system deck: %', result; end if;

  create_old := jsonb_build_object('id',gen_random_uuid(),'kind','create','cardId','a-example',
    'value','{"word":"café","note":"Đồ uống","level":3,"due":"2030-01-02"}'::jsonb,'deckIds',jsonb_build_array(a,b));
  result := public.dicta_vocab_library_apply(jsonb_build_array(create_old,create_old));
  if result->0->>'status' is distinct from 'saved' or result->0 is distinct from result->1
    or jsonb_array_length(public.dicta_vocab_library_card('a-example')->'deckIds') is distinct from 2
    or public.dicta_vocab_library_card('a-example')->>'level' is distinct from '3'
    then raise exception 'Atomic multi-deck create / receipt failed: %', result; end if;

  page := public.dicta_vocab_library_page('do uong',a,3,'due','prepositions',null,'2030-01-02');
  if page->>'total' is distinct from '1' or page->'cards'->0->>'id' is distinct from 'a-example'
    or public.dicta_vocab_library_page('aFÉ',a,null,'future','all',null,'2030-01-01')->>'total' is distinct from '1'
    or public.dicta_vocab_library_page('ung tu',null,null,'all','all',null)->>'total' is distinct from '1'
    then raise exception 'Case/accent, substring or filter handling failed: %', page; end if;

  result := public.dicta_vocab_library_duplicates('[
    {"word":" APPLY ","note":" ỨNG   TUYỂN "},
    {"word":"apply","note":"Áp dụng"},
    {"word":"apply","note":"Ứng tuyển","cardId":"a-old"}
  ]');
  if result is distinct from '[{"duplicateId":"a-old","similarId":null},{"duplicateId":null,"similarId":"a-old"},{"duplicateId":null,"similarId":null}]'::jsonb
    then raise exception 'Duplicate preview did not match normalized card identity: %', result; end if;

  duplicate_import := jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','unused-id','deckIds',jsonb_build_array(a),
    'fillMissing',true,'preserveSchedule',true,
    'value','{"word":"apply","note":"ứng tuyển","context":"Apply today","level":5,"due":"2040-01-01","family":[{"word":"application","part":"noun","note":"Đơn"}]}'::jsonb);
  imported := jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','fresh','deckIds',jsonb_build_array(b),
    'value','{"word":"fresh","note":"Mới","level":5,"stage":5,"due":"2030-01-05","lastReviewed":"2020-01-01"}'::jsonb);
  result := public.dicta_vocab_library_apply(jsonb_build_array(duplicate_import,duplicate_import,imported));
  first_row := public.dicta_vocab_library_card('a-old');
  if result->0->>'status' is distinct from 'existing' or result->0->>'cardId' is distinct from 'a-old' or result->0 is distinct from result->1
    or result->2->>'status' is distinct from 'saved' or result->2->>'cardId' is distinct from 'fresh'
    or first_row->>'context' is distinct from 'Apply today' or jsonb_array_length(first_row->'family') is distinct from 1
    or first_row->>'level' is distinct from '3' or first_row->>'due' is distinct from '2030-01-02'
    or not (first_row->'deckIds' ? a::text) or public.dicta_vocab_library_card('unused-id') is not null
    or public.dicta_vocab_library_card('fresh')->>'level' is distinct from '1'
    or public.dicta_vocab_library_card('fresh')->>'due' is distinct from '2030-01-05'
    or public.dicta_vocab_library_card('fresh')->>'lastReviewed' is not null
    then raise exception 'Import duplicated a card, lost a link or rewrote its schedule: %', result; end if;

  result := public.dicta_vocab_library_apply(jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'kind','content','cardId','a-example','version',1,'deckIds',jsonb_build_array(gen_random_uuid()),
      'value','{"word":"café","note":"Invalid attempt"}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','content','cardId','a-example','version',1,'deckIds',jsonb_build_array(a),
      'value','{"word":"café","note":"Đồ uống"}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','content','cardId','a-example','version',1,'deckIds',jsonb_build_array(b),
      'value','{"word":"café","note":"Stale attempt"}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','move','cardId','fresh','fromDeckId',b,'deckId',a)
  ));
  if result->0->>'status' is distinct from 'conflict' or result->1->>'version' is distinct from '2'
    or result->2->>'status' is distinct from 'conflict' or result->3->>'status' is distinct from 'saved'
    or public.dicta_vocab_library_card('a-example')->'deckIds' is distinct from jsonb_build_array(a)
    or public.dicta_vocab_library_card('fresh')->'deckIds' is distinct from jsonb_build_array(a)
    then raise exception 'Membership write was not atomic, or stale content overwrote data: %', result; end if;

  deck_removal := jsonb_build_object('id',gen_random_uuid(),'kind','deck-delete','deckId',a,'version',1);
  result := public.dicta_vocab_library_apply(jsonb_build_array(deck_removal,deck_removal));
  if result->0->>'affected' is distinct from '3' or result->0->>'version' is distinct from '2' or result->0 is distinct from result->1
    or public.dicta_vocab_library_card('a-example')->'deckIds' is distinct from jsonb_build_array(fallback)
    or public.dicta_vocab_library_card('fresh')->'deckIds' is distinct from jsonb_build_array(fallback)
    or jsonb_array_length(public.dicta_vocab_library_card('a-old')->'deckIds') is distinct from 1
    or public.dicta_vocab_library_context()->>'cardCount' is distinct from '3'
    then raise exception 'Deck delete affected cards or missed a fallback: %', result; end if;
  result := public.dicta_vocab_library_apply(jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-restore','deckId',a,'version',2,'dependsOn',deck_removal->>'id'),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-edit','deckId',a,'version',3,'value','{"sortOrder":-1}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','unlink','cardId','fresh','deckId',a),
    jsonb_build_object('id',gen_random_uuid(),'kind','link','cardId','fresh','deckId',b,'dependsOn',gen_random_uuid()),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-delete','deckId',fallback,'version',1)
  ));
  if result->0->>'status' is distinct from 'saved' or result->1->>'version' is distinct from '4'
    or result->2->>'status' is distinct from 'saved' or result->3->>'status' is distinct from 'conflict'
    or result->4->>'status' is distinct from 'conflict'
    or public.dicta_vocab_library_card('a-example')->'deckIds' is distinct from jsonb_build_array(a)
    or public.dicta_vocab_library_card('fresh')->'deckIds' is distinct from jsonb_build_array(fallback)
    or jsonb_array_length(public.dicta_vocab_library_card('a-old')->'deckIds') is distinct from 2
    or public.dicta_vocab_library_context()->'decks'->1->>'name' is distinct from 'Practice'
    then raise exception 'Deck undo, ordering, dependency or final unlink failed: %', result; end if;

  result := public.dicta_vocab_library_apply((
    select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','page-'||lpad(i::text,3,'0'),
      'value',jsonb_build_object('word','pagination '||i))) from generate_series(1,52) i
  ));
  page := public.dicta_vocab_library_page('pagination',null,1,'due','meaning',null);
  next_page := public.dicta_vocab_library_page('pagination',null,1,'due','meaning',page->>'next');
  if jsonb_array_length(result) is distinct from 52 or page->>'total' is distinct from '52' or next_page->>'total' is distinct from '52'
    or jsonb_array_length(page->'cards') is distinct from 50 or page->>'next' is distinct from 'page-050'
    or jsonb_array_length(next_page->'cards') is distinct from 2 or next_page->'cards'->0->>'id' is distinct from 'page-051'
    or next_page->>'next' is not null then raise exception 'Wrong keyset pagination: %', next_page; end if;

  guest_import := jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','guest-topic','preserveSchedule',true,
    'value','{"word":"guest vocabulary","topic":"From the guest notebook","level":4,"due":"2030-01-07"}'::jsonb);
  result := public.dicta_vocab_library_apply(jsonb_build_array(guest_import));
  if result->0->>'status' is distinct from 'saved'
    or public.dicta_vocab_library_card('guest-topic')->>'level' is distinct from '4' then
    raise exception 'Guest handoff did not preserve its schedule: %', result;
  end if;
  if not exists (
    select 1 from public.dicta_decks d join public.dicta_deck_cards dc
    on (d.user_id,d.id)=(dc.user_id,dc.deck_id)
    where dc.card_id='guest-topic' and d.name='From the guest notebook'
  ) then raise exception 'Guest handoff did not preserve its topic'; end if;
  perform public.dicta_vocab_library_apply(jsonb_build_array(jsonb_build_object(
    'id',gen_random_uuid(),'kind','delete','cardId','guest-topic','version',1)));
  guest_import := jsonb_set(guest_import,'{id}',to_jsonb(gen_random_uuid()));
  result := public.dicta_vocab_library_apply(jsonb_build_array(guest_import,guest_import));
  if result->0->>'status' is distinct from 'saved' or result->1 is distinct from result->0
    or result->0->>'cardId' is not distinct from 'guest-topic'
    or public.dicta_vocab_library_card('guest-topic') is not null
    or public.dicta_vocab_library_card(result->0->>'cardId')->>'word' is distinct from 'guest vocabulary' then
    raise exception 'Restoring an exported card reused its soft-deleted ID or was not idempotent: %', result;
  end if;

  perform set_config('request.jwt.claim.sub','11150000-0000-4000-8000-000000000004',true);
  begin
    perform public.dicta_vocab_library_context();
    raise exception 'Library opened on a non-active account';
  exception when object_not_in_prerequisite_state then null;
  end;
end $$;

do $$
declare
  owner_a constant uuid := '11150000-0000-4000-8000-000000000001';
  owner_b constant uuid := '11150000-0000-4000-8000-000000000002';
  deck_a constant uuid := '11151000-0000-4000-8000-000000000001';
  missing_deck constant uuid := '11151000-0000-4000-8000-000000000099';
  owner_create jsonb := jsonb_build_object('id',gen_random_uuid(),'kind','create','cardId','isolation-a',
    'deckIds',jsonb_build_array(deck_a),'value','{"word":"receipt isolation","note":"tài khoản A"}'::jsonb);
  owner_edit jsonb := jsonb_build_object('id',gen_random_uuid(),'kind','content','cardId','isolation-a',
    'version',1,'value','{"word":"receipt isolation","note":"chỉ A được sửa"}'::jsonb);
  owner_delete jsonb := jsonb_build_object('id',gen_random_uuid(),'kind','delete','cardId','isolation-a','version',2);
  owner_requests jsonb := jsonb_build_array(owner_create,owner_edit,owner_delete);
  requests_replayed_by_b jsonb := owner_requests;
  missing_target_requests jsonb := jsonb_build_array(
    owner_create || jsonb_build_object('id',gen_random_uuid(),'cardId','nonexistent','deckIds',jsonb_build_array(missing_deck)),
    owner_edit || jsonb_build_object('id',gen_random_uuid(),'cardId','nonexistent'),
    owner_delete || jsonb_build_object('id',gen_random_uuid(),'cardId','nonexistent'));
  owner_receipts jsonb;
  replay_receipts jsonb;
  missing_receipts jsonb;
  current_version_receipts jsonb;
  before_a jsonb;
  after_a jsonb;
  before_cards bigint;
  before_decks bigint;
  deck_version integer;
  context_b jsonb;
  export_b jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  owner_receipts := public.dicta_vocab_library_apply(owner_requests);
  if jsonb_array_length(owner_receipts) is distinct from 3
    or exists(select from jsonb_array_elements(owner_receipts) r where r->>'status' is distinct from 'saved') then
    raise exception 'Isolation fixture: A could not create, edit and delete its own card: %', owner_receipts;
  end if;
  -- Restore the card so the cross-owner read and write cases exercise a live row.
  if public.dicta_vocab_library_apply(jsonb_build_array(jsonb_build_object(
    'id',gen_random_uuid(),'kind','restore','cardId','isolation-a','version',3)))->0->>'status' is distinct from 'saved' then
    raise exception 'Isolation fixture: A could not restore its own card';
  end if;
  before_a := public.dicta_vocab_export() - 'exportedAt';
  select count(*) into before_cards from public.dicta_cards where user_id=owner_a;
  select count(*) into before_decks from public.dicta_decks where user_id=owner_a;
  select version into strict deck_version from public.dicta_decks where user_id=owner_a and id=deck_a;

  -- (c) A replays the original requests after restoring the card.
  if public.dicta_vocab_library_apply(owner_requests) is distinct from owner_receipts then
    raise exception 'Isolation (c): A did not receive its original receipts on replay';
  end if;
  if (select count(*) from public.dicta_cards where user_id=owner_a and id='isolation-a') is distinct from 1::bigint
    or (public.dicta_vocab_export() - 'exportedAt') is distinct from before_a then
    raise exception 'Isolation (c): A replay duplicated or changed a card or its membership';
  end if;

  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  -- (b) Direct table reads run with the same role and account claim as the Data API.
  if (select count(*) from public.dicta_cards where user_id=owner_a) <> 0 then
    raise exception 'Isolation (b): B saw A cards via direct RLS read';
  end if;
  if (select count(*) from public.dicta_decks where user_id=owner_a) <> 0
    or (select count(*) from public.dicta_deck_cards where user_id=owner_a) <> 0
    or (select count(*) from public.dicta_card_schedule where user_id=owner_a) <> 0 then
    raise exception 'Isolation (b): B saw A decks, memberships or schedules via direct RLS reads';
  end if;
  if has_table_privilege('authenticated','public.dicta_vocab_receipts','select')
    or has_table_privilege('authenticated','public.dicta_vocab_migrations','select')
    or has_table_privilege('authenticated','public.dicta_vocab_removed_memberships','select') then
    raise exception 'Isolation (b): authenticated users have direct read access to internal tables';
  end if;
  context_b := public.dicta_vocab_library_context();
  export_b := public.dicta_vocab_export();
  if public.dicta_vocab_library_card('isolation-a') is not null
    or public.dicta_vocab_library_page(p_deck=>deck_a)->'cards' is distinct from '[]'::jsonb
    or public.dicta_vocab_library_page()->>'total' is distinct from '0'
    or context_b->>'cardCount' is distinct from '0'
    or exists(select from jsonb_array_elements(context_b->'decks') d where d->>'id'=deck_a::text)
    or public.dicta_vocab_library_duplicates('[{"word":"receipt isolation","note":"chỉ A được sửa"}]')
      is distinct from '[{"duplicateId":null,"similarId":null}]'::jsonb
    or export_b->>'accountId' is distinct from owner_b::text
    or export_b->'cards' is distinct from '[]'::jsonb
    or export_b->'memberships' is distinct from '[]'::jsonb
    or export_b->'schedules' is distinct from '[]'::jsonb then
    raise exception 'Isolation (b): a read RPC exposed another account’s vocabulary';
  end if;

  -- (a) Reusing A's exact payload and IDs returns no A receipt or existence signal.
  replay_receipts := public.dicta_vocab_library_apply(requests_replayed_by_b);
  missing_receipts := public.dicta_vocab_library_apply(missing_target_requests);
  if jsonb_array_length(replay_receipts) is distinct from 3
    or jsonb_array_length(missing_receipts) is distinct from 3
    or exists(select from jsonb_array_elements(replay_receipts) r where r->>'status' is distinct from 'conflict')
    or exists(select from jsonb_array_elements(replay_receipts) with ordinality r(receipt, n)
      where r.receipt is not distinct from (owner_receipts->(r.n::integer-1))
        or (r.receipt-'id') is distinct from ((missing_receipts->(r.n::integer-1))-'id')) then
    raise exception 'Isolation (a): B replay returned A receipts or distinguished an existing target: %', replay_receipts;
  end if;
  -- Send a current version too, so a missing owner filter cannot be hidden by stale versions.
  current_version_receipts := public.dicta_vocab_library_apply(jsonb_build_array(
    owner_edit || jsonb_build_object('id',gen_random_uuid(),'version',4),
    owner_delete || jsonb_build_object('id',gen_random_uuid(),'version',4),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-edit','deckId',deck_a,'version',deck_version,
      'value','{"name":"cross-account edit"}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'kind','deck-delete','deckId',deck_a,'version',deck_version)
  ));
  if jsonb_array_length(current_version_receipts) is distinct from 4
    or exists(select from jsonb_array_elements(current_version_receipts) r where r->>'status' is distinct from 'conflict') then
    raise exception 'Isolation (a): B could modify an A card or deck with the current version: %', current_version_receipts;
  end if;
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  after_a := public.dicta_vocab_export() - 'exportedAt';
  if (select count(*) from public.dicta_cards where user_id=owner_a) is distinct from before_cards
    or (select count(*) from public.dicta_decks where user_id=owner_a) is distinct from before_decks then
    raise exception 'Isolation (a): A card or deck counts changed after B replay';
  end if;
  if after_a is distinct from before_a then
    raise exception 'Isolation (a): B modified or deleted A data';
  end if;
end $$;

-- (d) Independent of (a), so each distinct guarantee can be checked in isolation.
do $$
declare
  owner_a constant uuid := '11150000-0000-4000-8000-000000000001';
  owner_b constant uuid := '11150000-0000-4000-8000-000000000002';
  shared_id constant uuid := '11153000-0000-4000-8000-000000000001';
  shared_request_a jsonb := jsonb_build_object('id',shared_id,'kind','create','cardId','shared-a',
    'value','{"word":"first owner","note":"A"}'::jsonb);
  shared_request_b jsonb := jsonb_build_object('id',shared_id,'kind','create','cardId','shared-b',
    'value','{"word":"second owner","note":"B"}'::jsonb);
  shared_receipt_a jsonb;
  shared_receipt_b jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  shared_receipt_a := public.dicta_vocab_library_apply(jsonb_build_array(shared_request_a));
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  shared_receipt_b := public.dicta_vocab_library_apply(jsonb_build_array(shared_request_b));
  if shared_receipt_a->0->>'status' is distinct from 'saved' or shared_receipt_a->0->>'cardId' is distinct from 'shared-a'
    or shared_receipt_b->0->>'status' is distinct from 'saved' or shared_receipt_b->0->>'cardId' is distinct from 'shared-b'
    or public.dicta_vocab_library_apply(jsonb_build_array(shared_request_b)) is distinct from shared_receipt_b
    or public.dicta_vocab_library_card('shared-a') is not null
    or (select count(*) from public.dicta_cards where user_id=owner_b and id='shared-b') is distinct from 1::bigint then
    raise exception 'Isolation (d): the shared UUID collided or B received A’s result';
  end if;
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  if public.dicta_vocab_library_apply(jsonb_build_array(shared_request_a)) is distinct from shared_receipt_a
    or public.dicta_vocab_library_card('shared-b') is not null
    or (select count(*) from public.dicta_cards where user_id=owner_a and id='shared-a') is distinct from 1::bigint then
    raise exception 'Isolation (d): B displaced A’s receipt or card under the shared UUID';
  end if;
end $$;
reset role;

do $$
begin
  if (select count(distinct user_id) from public.dicta_vocab_receipts
    where operation_id='11153000-0000-4000-8000-000000000001') is distinct from 2::bigint
    or not exists (
      select from pg_constraint
      where conrelid='public.dicta_vocab_receipts'::regclass and contype='p'
        and pg_get_constraintdef(oid)='PRIMARY KEY (user_id, operation_id)'
    ) then
    raise exception 'Isolation (d): receipts are not persisted under a composite owner/operation key';
  end if;
end $$;

insert into public.dicta_cards(user_id,id,headword)
select '11150000-0000-4000-8000-000000000003','quota-'||i,'Quota '||i from generate_series(1,19999) i;
insert into public.dicta_card_schedule(user_id,card_id)
select user_id,id from public.dicta_cards where user_id='11150000-0000-4000-8000-000000000003';
insert into public.dicta_deck_cards(user_id,deck_id,card_id)
select c.user_id,d.id,c.id from public.dicta_cards c join public.dicta_decks d using(user_id)
where c.user_id='11150000-0000-4000-8000-000000000003' and d.kind='system';

set local role authenticated;
select set_config('request.jwt.claim.sub','11150000-0000-4000-8000-000000000003',true);
do $$
declare result jsonb;
begin
  result := public.dicta_vocab_library_apply('[
    {"id":"11152000-0000-4000-8000-000000000001","kind":"import","cardId":"quota-last","value":{"word":"Last"}},
    {"id":"11152000-0000-4000-8000-000000000002","kind":"import","cardId":"extra","value":{"word":"Extra"}},
    {"id":"11152000-0000-4000-8000-000000000003","kind":"import","cardId":"existing","value":{"word":"Quota 1"}}
  ]');
  if result->0->>'status' is distinct from 'saved' or result->1->>'status' is distinct from 'limit'
    or result->2->>'status' is distinct from 'existing' or result->2->>'cardId' is distinct from 'quota-1'
    or (select count(*) from public.dicta_cards) is distinct from 20000::bigint
    or (select count(*) from public.dicta_deck_cards) is distinct from 20000::bigint
    then raise exception 'Card quota or duplicate import at the limit failed: %', result; end if;
end $$;
reset role;
do $$
begin
  if has_function_privilege('anon','public.dicta_vocab_library_apply(jsonb)','execute')
    or has_function_privilege('anon','public.dicta_vocab_library_context(date)','execute')
    or has_table_privilege('authenticated','public.dicta_vocab_removed_memberships','select')
    then raise exception 'Library internals or authenticated RPCs grant excessive access'; end if;
end $$;
rollback;
