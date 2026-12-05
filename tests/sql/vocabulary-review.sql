begin;

insert into auth.users(id) values
  ('11160000-0000-4000-8000-000000000001'),('11160000-0000-4000-8000-000000000002');
select public.dicta_vocab_migrate('11160000-0000-4000-8000-000000000001');
select public.dicta_vocab_migrate('11160000-0000-4000-8000-000000000002');

insert into public.dicta_decks(user_id,id,name,kind,deleted_at) values
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000001','Review','user',null),
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000002','Overlapping','user',null),
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000003','Discarded','user',now()),
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000004','Large','user',null);

with fixture(id,meaning,due,deleted_at) as (
  values ('undated','Undated',null::date,null::timestamptz),
    ('old-b','Earlier',date '2026-11-21',null),
    ('old-a','Earlier still',date '2026-11-21',null),
    ('today','Due today',date '2026-12-04',null),
    ('future','Due later',date '2026-12-05',null),
    ('missing','',date '2026-12-03',null),
    ('space',U&'\3000'||chr(9),null,null),
    ('future-missing','',date '2026-12-06',null),
    ('deleted','Discarded',null,now())
), inserted as (
  insert into public.dicta_cards(user_id,id,headword,meaning,deleted_at)
  select '11160000-0000-4000-8000-000000000001',id,id,meaning,deleted_at from fixture
  returning user_id,id
)
insert into public.dicta_card_schedule(user_id,card_id,due)
select i.user_id,i.id,f.due from inserted i join fixture f using(id);

insert into public.dicta_deck_cards(user_id,deck_id,card_id)
select user_id,'11161000-0000-4000-8000-000000000001',id from public.dicta_cards
where user_id='11160000-0000-4000-8000-000000000001';
insert into public.dicta_deck_cards(user_id,deck_id,card_id) values
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000002','undated'),
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000002','today'),
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000003','undated');

insert into public.dicta_cards(user_id,id,headword,meaning)
values ('11160000-0000-4000-8000-000000000002','old-a','Old A','Only account B');
insert into public.dicta_card_schedule(user_id,card_id)
values ('11160000-0000-4000-8000-000000000002','old-a');

insert into public.dicta_cards(user_id,id,headword,meaning)
select '11160000-0000-4000-8000-000000000001','large-'||lpad(i::text,2,'0'),'Large '||i,'Meaning'
from generate_series(1,53) i;
insert into public.dicta_card_schedule(user_id,card_id,due)
select user_id,id,date '2027-01-01' from public.dicta_cards
where user_id='11160000-0000-4000-8000-000000000001' and id like 'large-%';
insert into public.dicta_deck_cards(user_id,deck_id,card_id)
select user_id,'11161000-0000-4000-8000-000000000004',id from public.dicta_cards
where user_id='11160000-0000-4000-8000-000000000001' and id like 'large-%';

set local role authenticated;
select set_config('request.jwt.claim.sub','11160000-0000-4000-8000-000000000001',true);
do $$
declare
  today constant date := '2026-12-04';
  main_deck constant uuid := '11161000-0000-4000-8000-000000000001';
  second_deck constant uuid := '11161000-0000-4000-8000-000000000002';
  deleted_deck constant uuid := '11161000-0000-4000-8000-000000000003';
  large_deck constant uuid := '11161000-0000-4000-8000-000000000004';
  empty_page constant jsonb := '{"cards":[],"next":null,"total":0,"skipped":0}';
  before_review jsonb := public.dicta_vocab_export() - 'exportedAt';
  first_page jsonb;
  second_page jsonb;
  result jsonb;
  seeded jsonb;
  seeded_again jsonb;
  snapshot jsonb;
begin
  first_page := public.dicta_vocab_review_page(p_today=>today,p_limit=>2);
  if first_page->'total' is distinct from '4'::jsonb or first_page->'skipped' is distinct from '2'::jsonb
    or jsonb_array_length(first_page->'cards') is distinct from 2
    or first_page->'cards'->0 is distinct from public.dicta_vocab_library_card('undated')
    or first_page->'cards'->1->>'id' is distinct from 'old-a'
    or jsonb_array_length(first_page->'cards'->0->'deckIds') is distinct from 2
    or first_page->'next'->>'id' is distinct from 'old-a' then
    raise exception 'Review due first page must include the undated card once and count only scoped missing meanings: %', first_page;
  end if;

  second_page := public.dicta_vocab_review_page(p_today=>today,p_limit=>2,
    p_after_key=>first_page->'next'->>'key',p_after_id=>first_page->'next'->>'id');
  if second_page->'total' is distinct from 'null'::jsonb or second_page->'skipped' is distinct from 'null'::jsonb
    or jsonb_array_length(second_page->'cards') is distinct from 2
    or second_page->'cards'->0->>'id' is distinct from 'old-b' or second_page->'cards'->1->>'id' is distinct from 'today'
    or second_page->'next' is distinct from 'null'::jsonb then
    raise exception 'Review due cursor must resume after the ID at a tied date and stop on the final page: %', second_page;
  end if;

  result := public.dicta_vocab_review_page(p_deck=>main_deck,p_scope=>'now',p_today=>today);
  if result->'total' is distinct from '5'::jsonb or result->'skipped' is distinct from '3'::jsonb
    or jsonb_array_length(result->'cards') is distinct from 5
    or result->'cards'->4->>'id' is distinct from 'future' then
    raise exception 'Review now must include future cards and future missing meanings from the selected deck: %', result;
  end if;

  result := public.dicta_vocab_review_page(p_deck=>second_deck,p_today=>today);
  if result->'total' is distinct from '2'::jsonb or result->'skipped' is distinct from '0'::jsonb
    or result->'cards'->1->>'id' is distinct from 'today'
    or public.dicta_vocab_review_page(p_deck=>deleted_deck,p_today=>today) is distinct from empty_page then
    raise exception 'Review deck must use active memberships of the selected deck: %', result;
  end if;

  first_page := public.dicta_vocab_review_page(p_deck=>large_deck,p_scope=>'now',p_today=>today,p_limit=>100);
  second_page := public.dicta_vocab_review_page(p_deck=>large_deck,p_scope=>'now',p_today=>today,
    p_after_key=>first_page->'next'->>'key',p_after_id=>first_page->'next'->>'id');
  if first_page->'total' is distinct from '53'::jsonb
    or jsonb_array_length(first_page->'cards') is distinct from 50
    or first_page->'next'->>'id' is distinct from 'large-50'
    or jsonb_array_length(second_page->'cards') is distinct from 3
    or second_page->'cards'->0->>'id' is distinct from 'large-51'
    or second_page->'next' is distinct from 'null'::jsonb then
    raise exception 'Review limit must cap the response at 50 and preserve the remainder of the queue';
  end if;

  first_page := public.dicta_vocab_review_page(p_limit=>0,p_today=>today);
  second_page := public.dicta_vocab_review_page(p_today=>today,
    p_after_key=>first_page->'next'->>'key',p_after_id=>first_page->'next'->>'id');
  if jsonb_array_length(first_page->'cards') is distinct from 1 or first_page->'next'->>'id' is distinct from 'undated'
    or second_page->'cards'->0->>'id' is distinct from 'old-a' then
    raise exception 'Review limit must clamp to one and the due cursor must work after an undated card';
  end if;

  seeded := public.dicta_vocab_review_page(p_deck=>main_deck,p_scope=>'now',p_order=>'random',p_seed=>'alpha',p_today=>today);
  first_page := public.dicta_vocab_review_page(p_deck=>main_deck,p_scope=>'now',p_order=>'random',p_seed=>'alpha',p_today=>today,p_limit=>2);
  seeded_again := public.dicta_vocab_review_page(p_deck=>main_deck,p_scope=>'now',p_order=>'random',p_seed=>'alpha',p_today=>today);
  second_page := public.dicta_vocab_review_page(p_deck=>main_deck,p_scope=>'now',p_order=>'random',p_seed=>'alpha',p_today=>today,
    p_after_key=>first_page->'next'->>'key',p_after_id=>first_page->'next'->>'id');
  result := public.dicta_vocab_review_page(p_deck=>main_deck,p_scope=>'now',p_order=>'random',p_seed=>'beta',p_today=>today);
  if seeded is distinct from seeded_again
    or ((first_page->'cards') || (second_page->'cards')) is distinct from seeded->'cards'
    or result->'cards' is not distinct from seeded->'cards'
    or (select count(distinct c->>'id') from jsonb_array_elements(result->'cards') c) is distinct from 5::bigint
    or second_page->'next' is distinct from 'null'::jsonb then
    raise exception 'Seeded review order must be repeatable, page consistently and vary by seed';
  end if;

  snapshot := public.dicta_vocab_review_snapshot(p_today=>today);
  if snapshot is distinct from '{
    "entries":[{"id":"undated","scheduleVersion":1},{"id":"old-a","scheduleVersion":1},
      {"id":"old-b","scheduleVersion":1},{"id":"today","scheduleVersion":1}],"total":4,"skipped":2
  }'::jsonb then
    raise exception 'Review snapshot must capture due entries, versions, and skipped meanings: %', snapshot;
  end if;

  snapshot := public.dicta_vocab_review_snapshot(p_deck=>main_deck,p_scope=>'now',p_today=>today);
  if snapshot->'total' is distinct from '5'::jsonb or snapshot->'skipped' is distinct from '3'::jsonb
    or snapshot->'entries'->4->>'id' is distinct from 'future'
    or public.dicta_vocab_review_snapshot(p_deck=>deleted_deck,p_today=>today)
      is distinct from '{"entries":[],"total":0,"skipped":0}'::jsonb then
    raise exception 'Review snapshot must honor review-now and active deck scope: %', snapshot;
  end if;

  result := public.dicta_vocab_review_cards('["today","unknown","undated","deleted"]');
  if result is distinct from jsonb_build_array(
    public.dicta_vocab_library_card('today'),public.dicta_vocab_library_card('undated'))
    or public.dicta_vocab_review_cards('[]') is distinct from '[]'::jsonb then
    raise exception 'Review hydration must return Phase 2 rows in request order and omit missing cards: %', result;
  end if;

  if (public.dicta_vocab_export() - 'exportedAt') is distinct from before_review then
    raise exception 'Review reads must leave the vocabulary snapshot and schedules intact';
  end if;
end $$;

select set_config('request.jwt.claim.sub','11160000-0000-4000-8000-000000000002',true);
do $$
declare
  result jsonb := public.dicta_vocab_review_page();
  other_deck uuid := '11161000-0000-4000-8000-000000000001';
  unknown_deck uuid := '11161000-0000-4000-8000-000000000099';
  snapshot jsonb;
begin
  if result->'total' is distinct from '1'::jsonb or result->'skipped' is distinct from '0'::jsonb
    or jsonb_array_length(result->'cards') is distinct from 1
    or result->'cards'->0->>'note' is distinct from 'Only account B' then
    raise exception 'Review exposed another owner’s cards, counts or content for the same card ID: %', result;
  end if;
  if public.dicta_vocab_review_page(p_deck=>other_deck) is distinct from '{"cards":[],"next":null,"total":0,"skipped":0}'::jsonb
    or public.dicta_vocab_review_page(p_deck=>other_deck) is distinct from public.dicta_vocab_review_page(p_deck=>unknown_deck) then
    raise exception 'Review distinguishes an existing deck owned by another user from an unknown deck';
  end if;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',auth.uid(),'app_metadata',jsonb_build_object('role','admin'))::text,true);
  snapshot := public.dicta_vocab_review_snapshot(p_today=>date '2026-12-04');
  result := public.dicta_vocab_review_cards('["undated","old-a","today"]');
  if snapshot is distinct from '{"entries":[{"id":"old-a","scheduleVersion":1}],"total":1,"skipped":0}'::jsonb
    or public.dicta_vocab_review_snapshot(p_deck=>other_deck)
      is distinct from '{"entries":[],"total":0,"skipped":0}'::jsonb
    or public.dicta_vocab_review_snapshot(p_deck=>other_deck)
      is distinct from public.dicta_vocab_review_snapshot(p_deck=>unknown_deck)
    or jsonb_array_length(result) is distinct from 1
    or result->0->>'id' is distinct from 'old-a'
    or result->0->>'note' is distinct from 'Only account B' then
    raise exception 'Review snapshot or hydration exposed another owner’s data to an authenticated admin claim: %, %',
      snapshot,result;
  end if;
  perform set_config('request.jwt.claims','',true);
end $$;
reset role;

insert into public.dicta_decks(user_id,id,name,kind) values
  ('11160000-0000-4000-8000-000000000001','11161000-0000-4000-8000-000000000005','Bounded Due','user');

insert into public.dicta_cards(user_id,id,headword,meaning)
select '11160000-0000-4000-8000-000000000001','bounded-'||lpad(i::text,3,'0'),'Bounded '||i,'Meaning'
from generate_series(1,501) i;
insert into public.dicta_card_schedule(user_id,card_id,due)
select user_id,id,
  case when id='bounded-501' then date '2026-12-05' else date '2026-12-04' end
from public.dicta_cards
where user_id='11160000-0000-4000-8000-000000000001' and id like 'bounded-%';
insert into public.dicta_deck_cards(user_id,deck_id,card_id)
select user_id,'11161000-0000-4000-8000-000000000005',id from public.dicta_cards
where user_id='11160000-0000-4000-8000-000000000001' and id like 'bounded-%';

set local role authenticated;
select set_config('request.jwt.claim.sub','11160000-0000-4000-8000-000000000001',true);
do $$
declare
  today constant date := '2026-12-04';
  bounded_deck constant uuid := '11161000-0000-4000-8000-000000000005';
  expected_ids text[] := array(select 'bounded-'||lpad(i::text,3,'0') from generate_series(1,500) i order by i);
  snapshot jsonb;
  snapshot_ids text[];
  sorted_ids text[];
  page_ids text[];
  all_paged_ids text[];
  reference_random_order text[];
  changed_order boolean := false;
  seed text;
  sort_order text;
  cursor_key text;
  cursor_id text;
  page jsonb;
begin
  foreach seed in array array['','alpha','beta','gamma','delta','epsilon','zeta',
    'eta','theta','iota','kappa','lambda','mu'] loop
    sort_order := case when seed='' then 'due' else 'random' end;
    snapshot := public.dicta_vocab_review_snapshot(p_deck=>bounded_deck,p_order=>sort_order,p_seed=>seed,p_today=>today);
    select array_agg(entry->>'id' order by position),array_agg(entry->>'id' order by entry->>'id')
      into snapshot_ids,sorted_ids
    from jsonb_array_elements(snapshot->'entries') with ordinality as e(entry,position);
    if snapshot->'total' is distinct from '500'::jsonb or snapshot->'skipped' is distinct from '0'::jsonb
      or sorted_ids is distinct from expected_ids
      or snapshot is distinct from public.dicta_vocab_review_snapshot(p_deck=>bounded_deck,p_order=>sort_order,
        p_seed=>seed,p_today=>today) then
      raise exception 'Review snapshot must return 500 unique due IDs in repeatable order for seed %', seed;
    end if;

    cursor_key := null;
    cursor_id := null;
    all_paged_ids := array[]::text[];
    for page_number in 1..10 loop
      page := public.dicta_vocab_review_page(p_deck=>bounded_deck,p_order=>sort_order,p_seed=>seed,
        p_after_key=>cursor_key,p_after_id=>cursor_id,p_limit=>50,p_today=>today);
      if jsonb_array_length(page->'cards') is distinct from 50
        or (page->'next' is distinct from 'null'::jsonb) is distinct from (page_number<10)
        or (page_number=1 and (page->'total' is distinct from '500'::jsonb
          or page->'skipped' is distinct from '0'::jsonb)) then
        raise exception 'Review page % must have 50 due rows with a cursor through page 9 for seed %', page_number,seed;
      end if;
      select array_agg(card->>'id' order by position) into page_ids
      from jsonb_array_elements(page->'cards') with ordinality as c(card,position);
      all_paged_ids := all_paged_ids || page_ids;
      cursor_key := page->'next'->>'key';
      cursor_id := page->'next'->>'id';
    end loop;
    if all_paged_ids is distinct from snapshot_ids then
      raise exception 'Review page traversal and snapshot must preserve the same order and unique IDs for seed %', seed;
    end if;
    if seed='' and snapshot_ids is distinct from expected_ids then
      raise exception 'Bounded due review must use the ID tie-breaker for non-null dates';
    end if;
    if seed='alpha' then
      reference_random_order := snapshot_ids;
    elsif seed<>'' and snapshot_ids is distinct from reference_random_order then
      changed_order := true;
    end if;
  end loop;
  if not changed_order then raise exception 'At least two fixed seeds must order the same 500 due cards differently'; end if;

  if jsonb_array_length(public.dicta_vocab_review_cards(to_jsonb(expected_ids[1:50]))) is distinct from 50 then
    raise exception 'Review hydration must accept 50 unique IDs';
  end if;
  begin
    perform public.dicta_vocab_review_cards(to_jsonb(expected_ids[1:51]));
    raise exception 'Review hydration accepted more than 50 IDs';
  exception when invalid_parameter_value then
    null;
  end;
  begin
    perform public.dicta_vocab_review_cards('["bounded-001","bounded-001"]');
    raise exception 'Review hydration accepted duplicate IDs';
  exception when invalid_parameter_value then
    null;
  end;
end $$;

select set_config('test.review_snapshot',
  public.dicta_vocab_review_snapshot(p_deck=>'11161000-0000-4000-8000-000000000001',p_today=>date '2026-12-04')::text,true);
reset role;

delete from public.dicta_cards where user_id='11160000-0000-4000-8000-000000000001' and id='old-b';

set local role authenticated;
do $$
declare
  captured jsonb := current_setting('test.review_snapshot')::jsonb;
  requested_ids jsonb;
  hydrated jsonb;
  current_snapshot jsonb;
  current_card jsonb;
  saved jsonb;
  stale jsonb;
begin
  saved := public.dicta_vocab_apply('[
    {"id":"11162000-0000-4000-8000-000000000001","kind":"create","cardId":"new-due",
      "value":{"word":"A new card","note":"Added after the snapshot"}},
    {"id":"11162000-0000-4000-8000-000000000002","kind":"delete","cardId":"undated","version":1},
    {"id":"11162000-0000-4000-8000-000000000003","kind":"content","cardId":"old-a","version":1,
      "value":{"word":"old-a","note":"Edited meaning"}},
    {"id":"11162000-0000-4000-8000-000000000004","kind":"schedule","cardId":"old-a","version":1,
      "value":{"level":4,"due":"2026-12-24","lastReviewed":"2026-12-04"}}
  ]');
  if (select count(*) from jsonb_array_elements(saved) as r(receipt) where receipt->>'status'='saved')<>4 then
    raise exception 'Review mutation fixtures were not saved: %', saved;
  end if;
  select jsonb_agg(entry->>'id' order by position) into requested_ids
  from jsonb_array_elements(captured->'entries') with ordinality as e(entry,position);
  hydrated := public.dicta_vocab_review_cards(requested_ids);
  current_snapshot := public.dicta_vocab_review_snapshot(p_today=>date '2026-12-04');
  if requested_ids is distinct from '["undated","old-a","old-b","today"]'::jsonb
    or (current_snapshot->'entries' @> '[{"id":"new-due","scheduleVersion":1}]'::jsonb) is distinct from true
    or jsonb_array_length(hydrated) is distinct from 2
    or hydrated->0->>'id' is distinct from 'old-a'
    or hydrated->0->>'note' is distinct from 'Edited meaning'
    or hydrated->0->'contentVersion' is distinct from '2'::jsonb
    or hydrated->0->'scheduleVersion' is distinct from '2'::jsonb
    or hydrated->1->>'id' is distinct from 'today' then
    raise exception 'Captured review IDs must exclude late additions and omit soft/hard deletes while hydrating current content: %', hydrated;
  end if;

  stale := public.dicta_vocab_apply(jsonb_build_array(jsonb_build_object(
    'id','11162000-0000-4000-8000-000000000005','kind','schedule','cardId',captured->'entries'->1->>'id',
    'version',captured->'entries'->1->'scheduleVersion',
    'value','{"level":2,"due":"2026-12-06","lastReviewed":"2026-12-05"}'::jsonb
  )));
  current_card := public.dicta_vocab_library_card('old-a');
  if stale->0->>'status' is distinct from 'conflict' or current_card is distinct from hydrated->0
    or current_card->'level' is distinct from '4'::jsonb
    or current_card->>'due' is distinct from '2026-12-24'
    or current_card->>'lastReviewed' is distinct from '2026-12-04' then
    raise exception 'A snapshot schedule version must conflict without replacing the current schedule: %, %', stale,current_card;
  end if;
end $$;
reset role;

set local role anon;
select set_config('request.jwt.claim.sub','11160000-0000-4000-8000-000000000001',true);
do $$
begin
  if has_function_privilege('public.dicta_vocab_review_snapshot(uuid,text,text,text,date)','execute')
    or has_function_privilege('public.dicta_vocab_review_cards(jsonb)','execute')
    or has_function_privilege('service_role','public.dicta_vocab_review_snapshot(uuid,text,text,text,date)','execute')
    or has_function_privilege('service_role','public.dicta_vocab_review_cards(jsonb)','execute') then
    raise exception 'Review snapshot and hydration RPCs must be restricted to authenticated users';
  end if;
  perform public.dicta_vocab_review_page();
  raise exception 'Anonymous role could execute the review RPC';
exception when insufficient_privilege then
  null;
end $$;
reset role;

rollback;
