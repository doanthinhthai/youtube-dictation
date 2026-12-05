begin;

insert into auth.users(id) values
  ('11170000-0000-4000-8000-000000000001'),('11170000-0000-4000-8000-000000000002');
select public.dicta_vocab_migrate('11170000-0000-4000-8000-000000000001');
select public.dicta_vocab_migrate('11170000-0000-4000-8000-000000000002');
insert into public.dicta_decks(user_id,id,name,kind) values
  ('11170000-0000-4000-8000-000000000001','11171000-0000-4000-8000-000000000001','Letter practice','user');

with cards(id,word,meaning,due,schedule_version) as (
  values ('letters','letter','chữ cái',date '2026-12-04',2),
    ('phrase','look  for','tìm',date '2026-12-04',3),
    ('hyphen','check-in','đăng ký',date '2026-12-03',1),
    ('accent',U&'cafe\0301','cà phê',null::date,4),
    ('spaces',U&'\FEFF\00A0ordinary\2003','bình thường',date '2026-12-01',1),
    ('number','r2d2','ví dụ',date '2026-12-02',1),
    ('punctuation','who?','ai',date '2026-12-03',1),
    ('no-meaning','coffee','',date '2026-12-02',1),
    ('future','agenda','chương trình',date '2026-12-07',1)
), inserted as (
  insert into public.dicta_cards(user_id,id,headword,meaning)
  select '11170000-0000-4000-8000-000000000001',id,word,meaning from cards returning id,user_id
)
insert into public.dicta_card_schedule(user_id,card_id,due,version)
select inserted.user_id,inserted.id,cards.due,cards.schedule_version from inserted join cards using(id);

insert into public.dicta_deck_cards(user_id,deck_id,card_id)
select user_id,'11171000-0000-4000-8000-000000000001',id from public.dicta_cards
where user_id='11170000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub','11170000-0000-4000-8000-000000000001',true);
do $$
declare
  scope_deck constant uuid := '11171000-0000-4000-8000-000000000001';
  today constant date := '2026-12-04';
  result jsonb;
  seeded jsonb;
  expected jsonb;
begin
  result := public.dicta_vocab_letter_review_snapshot(scope_deck,p_today=>today);
  if result->>'total' is distinct from '5'
    or result->>'skipped' is distinct from '1' or result->>'skippedWords' is distinct from '2'
    or result->'entries' is distinct from '[
      {"id":"accent","scheduleVersion":4},{"id":"spaces","scheduleVersion":1},{"id":"hyphen","scheduleVersion":1},
      {"id":"letters","scheduleVersion":2},{"id":"phrase","scheduleVersion":3}]'::jsonb then
    raise exception 'Letter review miscounted excluded words or changed the due snapshot: %',result;
  end if;

  result := public.dicta_vocab_letter_review_snapshot(scope_deck,'now','random','letters',today);
  seeded := public.dicta_vocab_review_snapshot(scope_deck,'now','random','letters',today);
  select jsonb_agg(entry order by position) into expected
  from jsonb_array_elements(seeded->'entries') with ordinality q(entry,position)
  where entry->>'id' not in ('number','punctuation');
  if result->>'total' is distinct from '6' or result->'entries' is distinct from expected then
    raise exception 'Letter review changed the seeded order or missed an eligible future card: %',result;
  end if;
end $$;

select set_config('request.jwt.claim.sub','11170000-0000-4000-8000-000000000002',true);
do $$
begin
  if public.dicta_vocab_letter_review_snapshot('11171000-0000-4000-8000-000000000001')
    is distinct from '{"entries":[],"total":0,"skipped":0,"skippedWords":0}'::jsonb then
    raise exception 'Letter review exposed a foreign deck';
  end if;
  if has_function_privilege('anon','public.dicta_vocab_letter_review_snapshot(uuid,text,text,text,date)','execute') then
    raise exception 'Anonymous role can execute letter review RPC';
  end if;
end $$;
reset role;
rollback;
