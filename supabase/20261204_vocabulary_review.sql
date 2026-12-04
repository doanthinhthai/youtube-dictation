begin;

create function public.dicta_vocab_review_page(
  p_deck uuid default null,p_scope text default 'due',p_order text default 'due',p_seed text default '',
  p_after_key text default null,p_after_id text default null,p_limit integer default 50,
  p_today date default current_date
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner uuid := public.dicta_vocab_library_owner();
  today date := coalesce(p_today,current_date);
  review_scope text := coalesce(p_scope,'due');
  review_order text := coalesce(p_order,'due');
  seed text := coalesce(p_seed,'');
  page_size integer := greatest(1,least(50,coalesce(p_limit,50)));
  after_due date;
begin
  if review_scope not in ('due','now') or review_order not in ('due','random')
    or char_length(seed)>128
    or (p_after_key is null)<>(p_after_id is null)
    or char_length(p_after_id) not between 1 and 150
    or char_length(p_after_key) not between 1 and 32
    or (review_order='random' and p_after_key !~ '^[0-9a-f]{32}$') then
    raise invalid_parameter_value using message='DICTA_VOCAB_REVIEW_FILTER';
  end if;
  if review_order='due' then after_due := p_after_key::date; end if;

  return (
    with scoped_schedule as not materialized (
      -- Use separate ranges of the owner/due index for dated and undated reviews.
      select s.card_id,s.due
      from public.dicta_card_schedule s
      where s.user_id=owner and (review_scope='now' or s.due<=today)
      union all
      select s.card_id,s.due
      from public.dicta_card_schedule s
      where review_scope='due' and s.user_id=owner and s.due is null
    ), scoped_cards as not materialized (
      select s.card_id as id,s.due,public.dicta_vocab_key(c.meaning)<>'' as has_meaning
      from scoped_schedule s join public.dicta_cards c on c.user_id=owner and c.id=s.card_id
      where c.deleted_at is null and (p_deck is null or exists(
        select 1
        from public.dicta_deck_cards dc join public.dicta_decks d on (d.user_id,d.id)=(dc.user_id,dc.deck_id)
        where dc.user_id=owner and dc.deck_id=p_deck and dc.card_id=c.id and d.deleted_at is null
      ))
    ), scored as not materialized (
      select id,
        case when review_order='due' then coalesce(due,'-infinity'::date) end as due_key,
        case when review_order='random' then md5(seed || ':' || id) end as random_key
      from scoped_cards where has_meaning
    ), candidates as materialized (
      select id,due_key,random_key from scored
      where p_after_id is null
        or (review_order='due' and (due_key,id)>(after_due,p_after_id))
        or (review_order='random' and (random_key,id)>(p_after_key,p_after_id))
      order by due_key,random_key,id
      limit page_size+1
    ), numbered as materialized (
      select *,row_number() over (order by due_key,random_key,id) as position from candidates
    )
    select jsonb_build_object(
      'cards',coalesce((
        select jsonb_agg(public.dicta_vocab_library_row(c,s) order by p.position)
        from numbered p
        join public.dicta_cards c on c.user_id=owner and c.id=p.id
        join public.dicta_card_schedule s on s.user_id=owner and s.card_id=p.id
        where p.position<=page_size
      ),'[]'::jsonb),
      'next',case when exists(select 1 from numbered where position=page_size+1) then (
        select jsonb_build_object('key',coalesce(to_jsonb(due_key),to_jsonb(random_key)),'id',id)
        from numbered where position=page_size
      ) end
    ) || case when p_after_id is null then (
      select jsonb_build_object('total',count(*) filter (where has_meaning),'skipped',count(*) filter (where not has_meaning))
      from scoped_cards
    ) else '{"total":null,"skipped":null}'::jsonb end
  );
end $$;

revoke all on function public.dicta_vocab_review_page(uuid,text,text,text,text,text,integer,date)
  from public,anon,authenticated,service_role;
grant execute on function public.dicta_vocab_review_page(uuid,text,text,text,text,text,integer,date) to authenticated;

commit;
