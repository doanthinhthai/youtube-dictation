-- Assert the Data API boundary for the complete Phase 1–4 vocabulary schema.
do $$
declare
  relation record;
  routine record;
  direct_reads constant text[] := array['dicta_cards','dicta_decks','dicta_deck_cards','dicta_card_schedule'];
  public_helpers constant text[] := array['dicta_vocab_key','dicta_vocab_text','dicta_vocab_details',
    'dicta_vocab_card_content','dicta_vocab_card_timing'];
  account_rpcs constant text[] := array['dicta_vocab_state','dicta_vocab_apply','dicta_vocab_page','dicta_vocab_export',
    'dicta_vocab_library_card','dicta_vocab_library_context','dicta_vocab_library_page','dicta_vocab_library_duplicates',
    'dicta_vocab_library_apply','dicta_vocab_review_page','dicta_vocab_review_snapshot','dicta_vocab_review_cards',
    'dicta_vocab_library_apply_patch','dicta_vocab_letter_review_snapshot'];
  seen_tables integer := 0;
  seen_rpcs integer := 0;
begin
  for relation in
    select c.oid, c.relname::text as name, c.relrowsecurity as enabled
    from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'
      and (c.relname=any(direct_reads) or left(c.relname,12)='dicta_vocab_')
  loop
    seen_tables := seen_tables+1;
    if not relation.enabled or has_table_privilege('anon',relation.oid,'select, insert, update, delete')
      or has_table_privilege('authenticated',relation.oid,'insert, update, delete')
      or has_table_privilege('authenticated',relation.oid,'select') is distinct from (relation.name=any(direct_reads)) then
      raise exception 'Unexpected vocabulary table grants or RLS: %', relation.name;
    end if;
    if relation.name=any(direct_reads) and not exists (
      select from pg_policy where polrelid=relation.oid and polcmd='*'
        and pg_get_expr(polqual,polrelid) like '%auth.uid()%'
        and pg_get_expr(polwithcheck,polrelid) like '%auth.uid()%'
    ) then raise exception 'Missing owner policy: %', relation.name; end if;
  end loop;
  if seen_tables <> 8 then raise exception 'Unexpected vocabulary table count: %',seen_tables; end if;

  for routine in
    select oid, proname::text as name, prosecdef as definer, proconfig
    from pg_proc where pronamespace='public'::regnamespace and left(proname,12)='dicta_vocab_'
  loop
    if routine.name=any(account_rpcs) then
      seen_rpcs := seen_rpcs+1;
      if pg_get_function_identity_arguments(routine.oid) ~ '\m(p_user|p_owner)\M' then
        raise exception 'Public vocabulary RPC takes an owner parameter: %', routine.name;
      end if;
    end if;
    if has_function_privilege('anon',routine.oid,'execute') is distinct from (routine.name=any(public_helpers))
      or has_function_privilege('authenticated',routine.oid,'execute') is distinct from
        (routine.name=any(public_helpers) or routine.name=any(account_rpcs)) then
      raise exception 'Unexpected vocabulary RPC grants: %', routine.name;
    end if;
    if routine.definer and not exists(select from unnest(routine.proconfig) v where v in ('search_path=""','search_path=')) then
      raise exception 'SECURITY DEFINER missing fixed empty search_path: %', routine.name;
    end if;
  end loop;
  if seen_rpcs <> cardinality(account_rpcs) then raise exception 'Missing account RPC or unexpected overload'; end if;
end $$;
