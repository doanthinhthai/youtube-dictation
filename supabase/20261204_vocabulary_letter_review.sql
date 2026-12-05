begin;

create function public.dicta_vocab_letter_review_snapshot(
  p_deck uuid default null,p_scope text default 'due',p_order text default 'due',
  p_seed text default '',p_today date default current_date
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner uuid := public.dicta_vocab_library_owner();
  snapshot jsonb := public.dicta_vocab_review_snapshot(p_deck,p_scope,p_order,p_seed,p_today);
  -- ECMAScript trim whitespace, including no-break spaces and a leading BOM.
  whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  eligible jsonb;
  eligible_count integer;
begin
  select coalesce(jsonb_agg(queue.entry order by queue.ordinal),'[]'::jsonb),count(*)::integer
  into eligible,eligible_count
  from jsonb_array_elements(snapshot->'entries') with ordinality queue(entry,ordinal)
  join public.dicta_cards c on c.user_id=owner and c.id=(queue.entry->>'id')
  where btrim(normalize(c.headword,NFC),whitespace) ~ '^[[:alpha:]]+([ -]+[[:alpha:]]+)*$';

  return jsonb_build_object('entries',eligible,'total',eligible_count,
    'skipped',snapshot->'skipped','skippedWords',(snapshot->>'total')::integer-eligible_count);
end $$;

revoke all on function public.dicta_vocab_letter_review_snapshot(uuid,text,text,text,date)
  from public,anon,authenticated,service_role;
grant execute on function public.dicta_vocab_letter_review_snapshot(uuid,text,text,text,date) to authenticated;

commit;
