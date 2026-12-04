begin;
insert into auth.users(id) values
 ('11110000-0000-4000-8000-000000000001'), ('11110000-0000-4000-8000-000000000002'),
 ('11110000-0000-4000-8000-000000000003'), ('11110000-0000-4000-8000-000000000004'),
 ('11110000-0000-4000-8000-000000000005');
insert into public.dicta_online_state (user_id,value) values
 ('11110000-0000-4000-8000-000000000001',
  '{"progress":{"lesson":{"index":1}},"words":[{"id":"old","word":"Apply","note":"Ứng tuyển","context":"Apply for a role.","family":[{"word":"application","part":"noun","note":"Đơn"}],"prepositions":[{"prompt":"apply ___ a role","answer":"for"}],"topic":"TOEIC","level":3,"due":"2026-12-24","lastReviewed":"2026-12-10"},{"id":"bare","word":"run"}]}'),
 ('11110000-0000-4000-8000-000000000003','{"words":[{"id":"x","word":"run"},{"id":"x","word":"go"}]}'),
 ('11110000-0000-4000-8000-000000000004','{"words":[{"id":"x","word":"run","family":[{"word":"runner"}]}]}');
do $$
declare a uuid := '11110000-0000-4000-8000-000000000001'; b uuid := '11110000-0000-4000-8000-000000000002';
begin
  if public.dicta_vocab_migrate(a) <> 2 or public.dicta_vocab_migrate(a) <> 2
    or public.dicta_vocab_migrate(b) <> 0 then raise exception 'Wrong backfill count'; end if;
  if (select count(*) from public.dicta_cards where user_id=a) <> 2
    or (select count(*) from public.dicta_decks where user_id=a) <> 2
    or (select count(*) from public.dicta_deck_cards where user_id=a) <> 2
    or not exists(select 1 from public.dicta_card_schedule where user_id=a and card_id='old' and level=3 and due='2026-12-24')
    then raise exception 'Migration lost a card, deck, membership or schedule'; end if;
  if not exists(select 1 from public.dicta_cards where user_id=a and id='bare' and family is null and prepositions is null)
    then raise exception 'Fields absent from the legacy card must retain starter-template fallback'; end if;
  for b in select id from auth.users where right(id::text,1) in ('3','4') loop
    begin
      perform public.dicta_vocab_migrate(b);
      raise exception 'Malformed source was accepted';
    exception when check_violation or unique_violation or invalid_parameter_value then null;
    end;
    if exists(select 1 from public.dicta_vocab_migrations where user_id=b)
      then raise exception 'Migration activated after failure'; end if;
  end loop;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','11110000-0000-4000-8000-000000000001',true);
do $$
declare
  content jsonb := '{"id":"11120000-0000-4000-8000-000000000001","kind":"content","cardId":"old","version":1,"value":{"word":"Apply","note":"Nghĩa mới","kind":"word"}}';
  review jsonb := '{"id":"11120000-0000-4000-8000-000000000002","kind":"schedule","cardId":"old","version":1,"value":{"level":4,"due":"2027-01-23","lastReviewed":"2026-12-24"}}';
  result jsonb;
  system_deck uuid;
begin
  result := public.dicta_vocab_apply(jsonb_build_array(content,review,review));
  if result->0->>'status' <> 'saved' or result->1->>'status' <> 'saved' or result->2 <> result->1
    then raise exception 'Independent writes or idempotency failed: %', result; end if;
  if (select meaning from public.dicta_cards where id='old') <> 'Nghĩa mới'
    or (select level from public.dicta_card_schedule where card_id='old') <> 4
    then raise exception 'Review overwrote content or content overwrote schedule'; end if;
  result := public.dicta_vocab_apply(jsonb_build_array(content || '{"id":"11120000-0000-4000-8000-000000000003"}'));
  if result->0->>'status' <> 'conflict' then raise exception 'Stale writer was accepted'; end if;
  result := public.dicta_vocab_apply(jsonb_build_array(content || '{
    "id":"11120000-0000-4000-8000-000000000013","version":2,"dependsOn":"11120000-0000-4000-8000-000000000003"
  }'));
  if result->0->>'status' <> 'conflict' then raise exception 'Dependent edit overwrote another device'; end if;
  result := public.dicta_vocab_apply('[{"id":"11120000-0000-4000-8000-000000000004","kind":"create","cardId":"duplicate","value":{"word":"  APPLY ","note":" nghĩa   mới ","kind":"word"}}]');
  if result->0->>'status' <> 'duplicate' then raise exception 'Normalized duplicate was accepted'; end if;
  result := public.dicta_vocab_apply('[{"id":"11120000-0000-4000-8000-000000000005","kind":"create","cardId":"different","value":{"word":"apply","note":"Áp dụng","kind":"word"}}]');
  if result->0->>'status' <> 'saved' then raise exception 'Different sense was rejected'; end if;
  result := public.dicta_vocab_apply('[{"id":"11120000-0000-4000-8000-000000000006","kind":"create","cardId":"bad","value":{"word":"x","prepositions":[{"prompt":"invalid"}]}}]');
  if result->0->>'status' <> 'invalid' then raise exception 'Malformed pattern was accepted'; end if;
  result := public.dicta_vocab_apply('[
    {"id":"11120000-0000-4000-8000-000000000007","kind":"delete","cardId":"old","version":2},
    {"id":"11120000-0000-4000-8000-000000000008","kind":"restore","cardId":"old","version":3}
  ]');
  if result->0->>'status' <> 'saved' or result->1->>'status' <> 'saved'
    or (select deleted_at from public.dicta_cards where id='old') is not null
    then raise exception 'Soft delete or undo failed'; end if;
  result := public.dicta_vocab_apply('[
    {"id":"11120000-0000-4000-8000-000000000014","kind":"schedule","cardId":"old","version":2,"value":{"level":5}},
    {"id":"11120000-0000-4000-8000-000000000015","kind":"content","cardId":"old","version":4,"value":{"word":"Apply","note":"Nghĩa cuối"}}
  ]');
  if result->0->>'status' <> 'saved' or result->1->>'status' <> 'saved'
    or (select meaning from public.dicta_cards where id='old') <> 'Nghĩa cuối'
    or (select level from public.dicta_card_schedule where card_id='old') <> 5
    then raise exception 'Content after review must preserve the review'; end if;
  select id into system_deck from public.dicta_decks where kind='system';
  result := public.dicta_vocab_apply(jsonb_build_array(
    jsonb_build_object('id','11120000-0000-4000-8000-000000000017','kind','link','cardId','old','deckId',system_deck)
  ));
  if result->0->>'status' <> 'saved' or (select count(*) from public.dicta_deck_cards where card_id='old') <> 2
    then raise exception 'A card should belong to two decks without changing its schedule'; end if;
  result := public.dicta_vocab_apply(jsonb_build_array(
    jsonb_build_object('id','11120000-0000-4000-8000-000000000018','kind','unlink','cardId','old','deckId',system_deck)
  ));
  if result->0->>'status' <> 'saved' or (select count(*) from public.dicta_deck_cards where card_id='old') <> 1
    or (select count(*) from public.dicta_card_schedule where card_id='old') <> 1
    then raise exception 'Removing membership broke the card or its schedule'; end if;
  perform public.dicta_online_apply_progress('[{"id":"11120000-0000-4000-8000-000000000009","at":1,"kind":"position","key":["lesson"],"value":2}]');
  if (select value #>> '{progress,lesson,index}' from public.dicta_online_state) <> '2'
    or (select value #>> '{words,0,note}' from public.dicta_online_state) <> 'Ứng tuyển'
    or public.dicta_vocab_state()->'state' ? 'words' then raise exception 'Progress touched legacy words'; end if;
  begin
    perform public.dicta_online_apply_progress('[{"id":"11120000-0000-4000-8000-000000000016","at":2,"kind":"word","key":["old"],"value":null}]');
    raise exception 'The old app mutated the backup after cutover';
  exception when object_not_in_prerequisite_state then null;
  end;
  perform set_config('request.jwt.claim.sub','11110000-0000-4000-8000-000000000002',true);
  if exists(select 1 from public.dicta_cards) or exists(select 1 from public.dicta_card_schedule)
    or exists(select 1 from public.dicta_deck_cards) or (select count(*) from public.dicta_decks) <> 1
    then raise exception 'RLS allowed a cross-account read'; end if;
  result := public.dicta_vocab_apply(jsonb_build_array(content));
  if result->0->>'status' <> 'conflict' then raise exception 'Cross-account write succeeded'; end if;
  begin
    insert into public.dicta_cards(user_id,id,headword) values ('11110000-0000-4000-8000-000000000001','forged','bad');
    raise exception 'Forged owner accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare a uuid := '11110000-0000-4000-8000-000000000001'; b uuid := '11110000-0000-4000-8000-000000000002';
begin
  begin
    insert into public.dicta_deck_cards(user_id,deck_id,card_id)
      select a,id,'old' from public.dicta_decks where user_id=b;
    raise exception 'Membership accepted a deck belonging to another account';
  exception when foreign_key_violation then null;
  end;
  update public.dicta_cards set deleted_at=now()-interval '31 days' where user_id=a and id='different';
  update public.dicta_cards set deleted_at=now()-interval '29 days' where user_id=a and id='bare';
  if public.dicta_vocab_purge() <> 1 then raise exception 'Purge must honor the 30-day retention'; end if;
  if not exists(select 1 from public.dicta_cards where user_id=a and id='bare')
    or exists(select 1 from public.dicta_card_schedule where user_id=a and card_id='different')
    then raise exception 'Purge lost a young tombstone or left orphan data'; end if;
  update public.dicta_vocab_migrations set active=false where user_id=a;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','11110000-0000-4000-8000-000000000001',true);
do $$
begin
  if public.dicta_vocab_state()->>'mode' <> 'rollback' or not (public.dicta_vocab_state()->'state' ? 'words')
    then raise exception 'Rollback failed to expose the legacy backup'; end if;
end $$;
reset role;

select public.dicta_vocab_migrate('11110000-0000-4000-8000-000000000005');
insert into public.dicta_cards(user_id,id,headword)
  select '11110000-0000-4000-8000-000000000005', 'card-'||i, 'headword '||i
  from generate_series(1,19999) as i;
insert into public.dicta_decks(user_id,name,kind)
  select '11110000-0000-4000-8000-000000000005', 'Topic '||i, 'user'
  from generate_series(1,199) as i;
insert into public.dicta_card_schedule(user_id,card_id)
  select user_id,id from public.dicta_cards where user_id='11110000-0000-4000-8000-000000000005';
insert into public.dicta_deck_cards(user_id,deck_id,card_id)
  select c.user_id,d.id,c.id from public.dicta_cards c join public.dicta_decks d using (user_id)
  where c.user_id='11110000-0000-4000-8000-000000000005' and d.kind='system';
set local role authenticated;
select set_config('request.jwt.claim.sub','11110000-0000-4000-8000-000000000005',true);
do $$
declare result jsonb;
begin
  result := public.dicta_vocab_apply('[
    {"id":"11120000-0000-4000-8000-000000000031","kind":"create","cardId":"outside","value":{"word":"outside","topic":"201st deck"}},
    {"id":"11120000-0000-4000-8000-000000000032","kind":"create","cardId":"card-last","value":{"word":"last"}},
    {"id":"11120000-0000-4000-8000-000000000033","kind":"create","cardId":"card-extra","value":{"word":"extra"}}
  ]');
  if result->0->>'status' <> 'deck_limit' or result->1->>'status' <> 'saved' or result->2->>'status' <> 'limit'
    or (select count(*) from public.dicta_cards) <> 20000
    or (select count(*) from public.dicta_card_schedule) <> 20000
    or (select count(*) from public.dicta_deck_cards) <> 20000
    or (select count(*) from public.dicta_vocab_page(null)) <> 500
    or exists(select 1 from public.dicta_cards where id='outside')
    then raise exception 'Quotas or atomic insertion failed: %', result; end if;
end $$;
rollback;
