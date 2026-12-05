begin;

create function public.dicta_vocab_review_snapshot(
  p_deck uuid default null,p_scope text default 'due',p_order text default 'due',
  p_seed text default '',p_today date default current_date
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner uuid := public.dicta_vocab_library_owner();
  today date := coalesce(p_today,current_date);
  review_scope text := coalesce(p_scope,'due');
  review_order text := coalesce(p_order,'due');
  seed text := coalesce(p_seed,'');
begin
  if review_scope not in ('due','now') or review_order not in ('due','random') or char_length(seed)>128 then
    raise invalid_parameter_value using message='DICTA_VOCAB_REVIEW_FILTER';
  end if;

  return (
    with scoped_schedule as not materialized (
      select s.card_id,s.due,s.version
      from public.dicta_card_schedule s
      where s.user_id=owner and (review_scope='now' or s.due<=today)
      union all
      select s.card_id,s.due,s.version
      from public.dicta_card_schedule s
      where review_scope='due' and s.user_id=owner and s.due is null
    ), scoped_cards as not materialized (
      select s.card_id as id,s.due,s.version,public.dicta_vocab_key(c.meaning)<>'' as has_meaning
      from scoped_schedule s join public.dicta_cards c on c.user_id=owner and c.id=s.card_id
      where c.deleted_at is null and (p_deck is null or exists(
        select 1
        from public.dicta_deck_cards dc join public.dicta_decks d on (d.user_id,d.id)=(dc.user_id,dc.deck_id)
        where dc.user_id=owner and dc.deck_id=p_deck and dc.card_id=c.id and d.deleted_at is null
      ))
    )
    select jsonb_build_object(
      'entries',coalesce(jsonb_agg(jsonb_build_object('id',id,'scheduleVersion',version) order by
        case when review_order='due' then coalesce(due,'-infinity'::date) end,
        case when review_order='random' then md5(seed || ':' || id) end,
        id
      ) filter (where has_meaning),'[]'::jsonb),
      'total',count(*) filter (where has_meaning),
      'skipped',count(*) filter (where not has_meaning)
    )
    from scoped_cards
  );
end $$;

create function public.dicta_vocab_review_cards(p_ids jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner uuid := public.dicta_vocab_library_owner();
begin
  if jsonb_typeof(p_ids) is distinct from 'array' then
    raise invalid_parameter_value using message='DICTA_VOCAB_REVIEW_IDS';
  end if;
  if jsonb_array_length(p_ids)>50 or exists(
    select 1 from jsonb_array_elements(p_ids) as item(value)
    group by item.value
    having count(*)>1 or jsonb_typeof(item.value)<>'string' or char_length(item.value #>> '{}') not between 1 and 150
  ) then
    raise invalid_parameter_value using message='DICTA_VOCAB_REVIEW_IDS';
  end if;

  return (
    select coalesce(jsonb_agg(public.dicta_vocab_library_row(c,s) order by requested.position),'[]'::jsonb)
    from jsonb_array_elements_text(p_ids) with ordinality as requested(id,position)
    join public.dicta_cards c on c.user_id=owner and c.id=requested.id
    join public.dicta_card_schedule s on (s.user_id,s.card_id)=(c.user_id,c.id)
    where c.deleted_at is null
  );
end $$;

revoke all on function public.dicta_vocab_review_snapshot(uuid,text,text,text,date),
  public.dicta_vocab_review_cards(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.dicta_vocab_review_snapshot(uuid,text,text,text,date),
  public.dicta_vocab_review_cards(jsonb) to authenticated;

commit;
