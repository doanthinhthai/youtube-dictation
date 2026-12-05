begin;
insert into auth.users(id) values ('29290000-0000-4000-8000-000000000001'),
 ('29290000-0000-4000-8000-000000000002'), ('29290000-0000-4000-8000-000000000003'),
 ('29290000-0000-4000-8000-000000000004'), ('29290000-0000-4000-8000-000000000005');
insert into public.dicta_online_state(user_id,value) values
 ('29290000-0000-4000-8000-000000000001','{"progress":{"listening":true},"words":[
   {"id":"first","word":" ＡＰＰＬＹ ","kind":"word","note":" Ứng   tuyển ","topic":"TOEIC","level":2,"due":"2027-01-02","context":"Apply for the job.","family":[{"word":"application","part":"noun","note":"đơn"}]},
   {"id":"second","word":"apply","note":"ứng tuyển","topic":"Interviews","level":5,"due":"2027-02-03","prepositions":[{"prompt":"apply ___ a job","answer":"for"}]},
   {"id":"other-sense","word":"apply","note":"Áp dụng"}
 ]}'),
 ('29290000-0000-4000-8000-000000000002','{"words":[
   {"id":"t1","word":"bank","note":"ngân hàng","level":2},{"id":"t2","word":"BANK","note":"ngân hàng","level":4}
 ]}'),
 ('29290000-0000-4000-8000-000000000003','{"words":[
   {"id":"bad-family","word":"run","family":[{"word":"runner"}]},
   {"id":"bad-date","word":"go","due":"2026-02-31"},
   {"id":"repeated","word":"a"},{"id":"repeated","word":"b"}
 ]}'),
 ('29290000-0000-4000-8000-000000000004','{"words":null}'),
 ('29290000-0000-4000-8000-000000000005','{"words":[{"id":"u","word":"blend"},{"id":"v","word":"blend"}]}');
do $test$
declare
  a uuid := '29290000-0000-4000-8000-000000000001';
  b uuid := '29290000-0000-4000-8000-000000000002';
  c uuid := '29290000-0000-4000-8000-000000000003';
  d uuid := '29290000-0000-4000-8000-000000000004';
  e uuid := '29290000-0000-4000-8000-000000000005';
  report jsonb; saved jsonb; source jsonb;
begin
  report := public.dicta_vocab_rollout_report(a);
  if (report->>'cardCount')::int is distinct from 3
    or (report->>'canMigrate')::boolean is distinct from false
    or report#>>'{duplicateGroups,0,winnerOrdinal}' is distinct from '1'
    or report#>>'{duplicateGroups,0,cards,1,level}' is distinct from '5'
    or report#>>'{duplicateGroups,0,cards,1,due}' is distinct from '2027-02-03'
    then raise exception 'Report did not identify duplicate cards and rank by completeness: %', report; end if;
  if exists(select 1 from public.dicta_vocab_merge_plans) or exists(select 1 from public.dicta_vocab_migrations)
    then raise exception 'Preview mutated migration state'; end if;
  if public.dicta_vocab_rollout_report(b)#>>'{duplicateGroups,0,winnerOrdinal}' is distinct from '2'
    then raise exception 'Higher level should break completeness ties'; end if;
  if jsonb_array_length(public.dicta_vocab_rollout_report(c)->'invalidCards')<>4
    or (public.dicta_vocab_rollout_report(d)->>'canMigrate')::boolean is distinct from false
    then raise exception 'Malformed cards were omitted from the report'; end if;
  begin
    perform public.dicta_vocab_rollout_report(a,'{"1":3}');
    raise exception 'Accepted a winner outside the group';
  exception when invalid_parameter_value then null;
  end;

  saved := public.dicta_vocab_snapshot(a);
  source := saved->'legacyWords';
  if jsonb_array_length(source)<>3 or saved->>'sourceChecksum' is distinct from report->>'sourceChecksum'
    then raise exception 'Incomplete pre-merge backup'; end if;
  perform public.dicta_vocab_stage_merge(a,report->>'sourceChecksum','{"1":2}');
  if exists(select 1 from public.dicta_vocab_migrations where user_id=a)
    or not (public.dicta_vocab_rollout_report(a)->>'migrationReady')::boolean
    or (select value->'words' from public.dicta_online_state where user_id=a) is distinct from source
    then raise exception 'Staging modified the live legacy catalog or activated the account'; end if;
  if public.dicta_vocab_migrate(a)<>2 or public.dicta_vocab_migrate(a)<>2 then raise exception 'Wrong count after merged migration'; end if;
  if (select value->'words' from public.dicta_online_state where user_id=a) is distinct from source
    or not exists(select 1 from public.dicta_cards where user_id=a and id='second'
      and example='Apply for the job.' and jsonb_array_length(family)=1 and jsonb_array_length(prepositions)=1)
    or not exists(select 1 from public.dicta_card_schedule where user_id=a and card_id='second' and level=5 and due='2027-02-03')
    or (select count(*) from public.dicta_deck_cards where user_id=a and card_id='second')<>2
    then raise exception 'Merge lost content, membership, schedule or legacy data'; end if;

  report := public.dicta_vocab_rollout_report(e);
  perform public.dicta_vocab_stage_merge(e,report->>'sourceChecksum','{"1":1}');
  update public.dicta_online_state set value=jsonb_set(value,'{words,0,note}','"changed"') where user_id=e;
  if not (public.dicta_vocab_rollout_report(e)->>'stagedStale')::boolean
    or (public.dicta_vocab_rollout_report(e)->>'migrationReady')::boolean
    then raise exception 'Report omitted stale merge plan'; end if;
  begin
    perform public.dicta_vocab_migrate(e);
    raise exception 'Migrated despite a change after approval';
  exception when object_not_in_prerequisite_state then null;
  end;
end $test$;
set local role authenticated;
select set_config('request.jwt.claim.sub','29290000-0000-4000-8000-000000000001',true);
do $test$
declare snapshot jsonb;
begin
  snapshot := public.dicta_vocab_export();
  if jsonb_array_length(snapshot->'cards')<>2 or jsonb_array_length(snapshot->'schedules')<>2
    or jsonb_array_length(snapshot->'memberships')<>3 or jsonb_array_length(snapshot->'decks')<>3
    or snapshot->>'accountId' is distinct from auth.uid()::text
    then raise exception 'Full account export is incomplete'; end if;
  if has_function_privilege('authenticated','public.dicta_vocab_snapshot(uuid)','execute')
    or has_function_privilege('authenticated','public.dicta_vocab_rollout_report(uuid,jsonb)','execute')
    or has_function_privilege('authenticated','public.dicta_vocab_stage_merge(uuid,text,jsonb)','execute')
    or has_table_privilege('authenticated','public.dicta_vocab_merge_plans','select')
    then raise exception 'Browser can access admin migration controls'; end if;
  perform set_config('request.jwt.claim.sub','29290000-0000-4000-8000-000000000002',true);
  if public.dicta_vocab_export()->>'accountId' is distinct from auth.uid()::text
    or jsonb_array_length(public.dicta_vocab_export()->'cards')<>0
    then raise exception 'Export leaked another account'; end if;
end $test$;
reset role;
update public.dicta_cards set meaning='Nghĩa sửa sau chuyển đổi',version=version+1
  where user_id='29290000-0000-4000-8000-000000000001' and id='second';
update public.dicta_card_schedule set due='2027-03-05',version=version+1
  where user_id='29290000-0000-4000-8000-000000000001' and card_id='second';
update public.dicta_vocab_migrations set active=false
  where user_id='29290000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','29290000-0000-4000-8000-000000000001',true);
do $test$
declare snapshot jsonb := public.dicta_vocab_export();
begin
  if snapshot->>'mode' <> 'rollback'
    or not exists(select 1 from jsonb_array_elements(snapshot->'cards') as cards(card)
      where card->>'id'='second' and card->>'meaning'='Nghĩa sửa sau chuyển đổi')
    or not exists(select 1 from jsonb_array_elements(snapshot->'schedules') as schedules(schedule)
      where schedule->>'card_id'='second' and schedule->>'due'='2027-03-05')
    or jsonb_array_length(snapshot->'legacyWords')<>3
    then raise exception 'Rollback lost new edits or excluded them from the export'; end if;
end $test$;
set local role anon;
do $test$
begin
  begin
    perform public.dicta_vocab_export();
    raise exception 'Anon exported account';
  exception when insufficient_privilege then null;
  end;
end $test$;
rollback;
