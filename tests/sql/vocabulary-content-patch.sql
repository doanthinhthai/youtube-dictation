begin;

insert into auth.users(id) values
  ('11170000-0000-4000-8000-000000000001'),('11170000-0000-4000-8000-000000000002');
select public.dicta_vocab_migrate('11170000-0000-4000-8000-000000000001');
select public.dicta_vocab_migrate('11170000-0000-4000-8000-000000000002');

insert into public.dicta_decks(user_id,id,name,kind) values
  ('11170000-0000-4000-8000-000000000001','11171000-0000-4000-8000-000000000001','First','user'),
  ('11170000-0000-4000-8000-000000000001','11171000-0000-4000-8000-000000000002','Second','user');

set local role authenticated;
do $$
declare
  owner_a constant uuid := '11170000-0000-4000-8000-000000000001';
  owner_b constant uuid := '11170000-0000-4000-8000-000000000002';
  deck_a constant uuid := '11171000-0000-4000-8000-000000000001';
  deck_b constant uuid := '11171000-0000-4000-8000-000000000002';
  create_id constant uuid := gen_random_uuid();
  note_id constant uuid := gen_random_uuid();
  clear_id constant uuid := gen_random_uuid();
  delete_id constant uuid := gen_random_uuid();
  create_card jsonb := jsonb_build_object('id',create_id,'kind','create','cardId','legacy-with-fallback',
    'deckIds',jsonb_build_array(deck_a),'value',
    '{"word":"apply","note":"Earlier meaning","context":"Please apply now.","kind":"word","partOfSpeech":"verb",
      "source":"Lesson source","lessonId":"lesson-a","topic":"Legacy topic","level":3,"due":"2030-01-02"}'::jsonb);
  note_patch jsonb := jsonb_build_object('id',note_id,'kind','content-patch','cardId','legacy-with-fallback',
    'version',1,'dependsOn',create_id,'value','{"note":"Updated meaning"}'::jsonb);
  clear_patch jsonb := jsonb_build_object('id',clear_id,'kind','content-patch','cardId','legacy-with-fallback',
    'version',2,'deckIds',jsonb_build_array(deck_b),'value','{"family":[],"prepositions":[]}'::jsonb);
  patch_template jsonb := jsonb_build_object('kind','content-patch','cardId','legacy-with-fallback','version',3);
  receipts jsonb;
  note_receipt jsonb;
  card jsonb;
  cleared_card jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_a::text,true);

  receipts := public.dicta_vocab_library_apply_patch(jsonb_build_array(create_card,note_patch));
  note_receipt := receipts->1;
  card := public.dicta_vocab_library_card('legacy-with-fallback');
  if receipts->0->>'status' is distinct from 'saved'
    or note_receipt is distinct from jsonb_build_object('id',note_id,'status','saved','cardId','legacy-with-fallback','version',2)
    or card->>'note' is distinct from 'Updated meaning'
    or card->>'contentVersion' is distinct from '2' then
    raise exception 'Content patch did not apply in order after a dependent create: %', receipts;
  end if;
  if card->>'word' is distinct from 'apply' or card->>'context' is distinct from 'Please apply now.'
    or card->>'kind' is distinct from 'word' or card->>'partOfSpeech' is distinct from 'verb'
    or card->>'source' is distinct from 'Lesson source' or card->>'lessonId' is distinct from 'lesson-a'
    or card->>'topic' is distinct from 'Legacy topic' or card->'deckIds' is distinct from jsonb_build_array(deck_a)
    or not exists(select from public.dicta_cards c where c.user_id=owner_a and c.id='legacy-with-fallback'
      and c.family is null and c.prepositions is null) then
    raise exception 'Note-only patch changed an omitted content field or deck membership: %', card;
  end if;
  if card->>'level' is distinct from '3' or card->>'due' is distinct from '2030-01-02'
    or card->>'scheduleVersion' is distinct from '1' then
    raise exception 'Content patch changed the schedule: %', card;
  end if;

  receipts := public.dicta_vocab_library_apply_patch(jsonb_build_array(clear_patch));
  cleared_card := public.dicta_vocab_library_card('legacy-with-fallback');
  if receipts->0->>'status' is distinct from 'saved' or cleared_card->>'contentVersion' is distinct from '3'
    or cleared_card->'deckIds' is distinct from jsonb_build_array(deck_b)
    or not exists(select from public.dicta_cards c where c.user_id=owner_a and c.id='legacy-with-fallback'
      and c.family='[]'::jsonb and c.prepositions='[]'::jsonb) then
    raise exception 'Explicit empty details or changed deck membership were lost: %', cleared_card;
  end if;

  receipts := public.dicta_vocab_library_apply_patch(jsonb_build_array(
    patch_template || jsonb_build_object('id',gen_random_uuid(),'version',2,'value','{"note":"Stale edit"}'::jsonb),
    note_patch || jsonb_build_object('value',42)));
  if receipts->0->>'status' is distinct from 'conflict' or receipts->1 is distinct from note_receipt
    or public.dicta_vocab_library_card('legacy-with-fallback') is distinct from cleared_card then
    raise exception 'Stale patch or receipt replay changed the latest card: %', receipts;
  end if;

  receipts := public.dicta_vocab_library_apply_patch(jsonb_build_array(
    patch_template || jsonb_build_object('id',gen_random_uuid(),'value',42),
    patch_template || jsonb_build_object('id',gen_random_uuid(),'value','{"level":5,"note":"New note"}'::jsonb),
    patch_template || jsonb_build_object('id',gen_random_uuid(),'value','{"family":4}'::jsonb),
    patch_template || jsonb_build_object('id',gen_random_uuid(),'dependsOn',gen_random_uuid(),'value','{"note":"Blocked"}'::jsonb)));
  if receipts->0->>'status' is distinct from 'invalid' or receipts->1->>'status' is distinct from 'invalid'
    or receipts->2->>'status' is distinct from 'invalid' or receipts->3->>'status' is distinct from 'conflict'
    or public.dicta_vocab_library_card('legacy-with-fallback') is distinct from cleared_card then
    raise exception 'Malformed or dependency-blocked patch returned the wrong receipt: %', receipts;
  end if;

  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  receipts := public.dicta_vocab_library_apply_patch(jsonb_build_array(
    patch_template || jsonb_build_object('id',clear_id,'value','{"note":"Foreign edit"}'::jsonb),
    patch_template || jsonb_build_object('id',gen_random_uuid(),'cardId','missing','value','{"note":"Missing edit"}'::jsonb)));
  if receipts->0 is distinct from jsonb_build_object('id',clear_id,'status','conflict')
    or ((receipts->0)-'id') is distinct from ((receipts->1)-'id')
    or public.dicta_vocab_library_card('legacy-with-fallback') is not null then
    raise exception 'Foreign content patch exposed data or a saved receipt: %', receipts;
  end if;

  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  if public.dicta_vocab_library_card('legacy-with-fallback') is distinct from cleared_card then
    raise exception 'Foreign content patch changed the owner card';
  end if;
  receipts := public.dicta_vocab_library_apply_patch(jsonb_build_array(
    jsonb_build_object('id',delete_id,'kind','delete','cardId','legacy-with-fallback','version',3),
    patch_template || jsonb_build_object('id',gen_random_uuid(),'dependsOn',delete_id,'version',4,'value','{"note":"Deleted edit"}'::jsonb),
    note_patch));
  if receipts->0->>'status' is distinct from 'saved' or receipts->1->>'status' is distinct from 'conflict'
    or receipts->2 is distinct from note_receipt or public.dicta_vocab_library_card('legacy-with-fallback') is not null then
    raise exception 'Deleted card accepted a content patch or lost an earlier receipt: %', receipts;
  end if;
end $$;
reset role;

set local role anon;
do $$
begin
  perform public.dicta_vocab_library_apply_patch('[]');
  raise exception 'Anonymous role executed the authenticated content patch RPC';
exception when insufficient_privilege then
  if has_function_privilege('anon','public.dicta_vocab_library_apply_patch(jsonb)','execute') then
    raise exception 'Anonymous role has execute privilege on the content patch RPC';
  end if;
end $$;
reset role;

rollback;
