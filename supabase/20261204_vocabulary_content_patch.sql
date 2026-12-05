begin;

create function public.dicta_vocab_library_apply_patch(p_ops jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner uuid := auth.uid();
  op jsonb;
  payload jsonb;
  current_content jsonb;
  response jsonb := '[]';
begin
  if owner is null then raise insufficient_privilege; end if;
  if jsonb_typeof(p_ops) is distinct from 'array' then
    raise invalid_parameter_value using message='DICTA_VOCAB_BATCH';
  end if;
  if jsonb_array_length(p_ops) not between 1 and 200 then
    raise invalid_parameter_value using message='DICTA_VOCAB_BATCH';
  end if;
  if octet_length(p_ops::text)>2000000 then raise invalid_parameter_value using message='DICTA_VOCAB_BATCH_BYTES'; end if;
  perform public.dicta_vocab_lock(owner);
  perform public.dicta_vocab_library_owner();

  for op in select value from jsonb_array_elements(p_ops) with ordinality order by ordinality loop
    if op->>'kind'='content-patch' then
      payload := op->'value';
      -- Keep schedule fields and other unsupported keys out of a content patch.
      -- The content operation records an invalid receipt for a malformed value.
      if jsonb_typeof(payload) is distinct from 'object' then
        payload := null;
      elsif payload-array['word','note','context','kind','partOfSpeech','source','lessonId','topic','family','prepositions']<>'{}'::jsonb then
        payload := null;
      else
        select public.dicta_vocab_card_content(c) into current_content
        from public.dicta_cards c
        where c.user_id=owner and c.id=op->>'cardId' and c.deleted_at is null;

        -- A missing row still needs a valid base word so Phase 2 can validate the
        -- supplied values before returning its usual conflict for the missing row.
        payload := coalesce(current_content,'{"word":"unavailable card"}'::jsonb) || payload;
      end if;
      op := op || jsonb_build_object('kind','content','value',payload);
    end if;

    -- Apply before reading the next patch so ordered operations can depend on each other.
    response := response || public.dicta_vocab_library_apply(jsonb_build_array(op));
  end loop;
  return response;
end $$;

revoke all on function public.dicta_vocab_library_apply_patch(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.dicta_vocab_library_apply_patch(jsonb) to authenticated;

commit;
