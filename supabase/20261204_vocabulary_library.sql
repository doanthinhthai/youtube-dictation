begin;

alter table public.dicta_decks add column version integer not null default 1 check (version>0);
-- Phase 1's index covers only root decks and allows a legacy topic to share the
-- system name. Enforce account-wide uniqueness between active user decks.
create unique index dicta_decks_library_name
  on public.dicta_decks(user_id,public.dicta_vocab_key(name))
  where kind='user' and deleted_at is null;
create index dicta_cards_library_active on public.dicta_cards(user_id,id) where deleted_at is null;

-- Keep the links of a deleted deck for undo without leaving links that an older
-- client would mistake for active membership.
create table public.dicta_vocab_removed_memberships (
  user_id uuid not null,
  deck_id uuid not null,
  card_id text not null,
  added_at timestamptz not null,
  fallback_added_at timestamptz,
  primary key(user_id,deck_id,card_id),
  foreign key(user_id,deck_id) references public.dicta_decks(user_id,id) on delete cascade,
  foreign key(user_id,card_id) references public.dicta_cards(user_id,id) on delete cascade
);
create index dicta_vocab_removed_memberships_card on public.dicta_vocab_removed_memberships(user_id,card_id);
alter table public.dicta_vocab_removed_memberships enable row level security;
revoke all on public.dicta_vocab_removed_memberships from public,anon,authenticated,service_role;

create function public.dicta_vocab_library_fold(p_text text) returns text
language sql immutable strict set search_path='' as $$
  select translate(regexp_replace(normalize(public.dicta_vocab_key(p_text),NFD),U&'[\0300-\036f]','','g'),'đ','d')
$$;

create function public.dicta_vocab_library_search_text(p_word text,p_meaning text) returns text
language sql immutable strict set search_path='' as $$
  select public.dicta_vocab_library_fold(p_word) || chr(10) || public.dicta_vocab_library_fold(p_meaning)
$$;

create function public.dicta_vocab_library_grams(p_text text) returns text[]
language sql immutable strict set search_path='' as $$
  select coalesce(array_agg(distinct substr(p_text,i,3)),array[]::text[])
  from generate_series(1,char_length(p_text)-2) i
$$;

-- Built-in GIN array operators prefilter substring searches of three or more
-- characters. The final strpos check verifies order and the field boundary.
create index dicta_cards_library_search on public.dicta_cards using gin
  (public.dicta_vocab_library_grams(public.dicta_vocab_library_search_text(headword,meaning)))
  where deleted_at is null;

create function public.dicta_vocab_library_owner() returns uuid
language plpgsql stable set search_path='' as $$
declare owner uuid := auth.uid();
begin
  if owner is null then raise insufficient_privilege; end if;
  if not exists(select 1 from public.dicta_vocab_migrations where user_id=owner and active) then
    raise object_not_in_prerequisite_state using message='DICTA_VOCAB_NOT_ACTIVE';
  end if;
  return owner;
end $$;

create function public.dicta_vocab_library_row(c public.dicta_cards,s public.dicta_card_schedule) returns jsonb
language sql stable set search_path='' as $$
  select public.dicta_vocab_card_content(c) || public.dicta_vocab_card_timing(s) ||
    jsonb_build_object('id',c.id,'contentVersion',c.version,'scheduleVersion',s.version,'createdAt',c.created_at,
      'deckIds',coalesce((select jsonb_agg(dc.deck_id order by dc.deck_id)
        from public.dicta_deck_cards dc join public.dicta_decks d on (d.user_id,d.id)=(dc.user_id,dc.deck_id)
        where dc.user_id=c.user_id and dc.card_id=c.id and d.deleted_at is null),'[]'::jsonb))
$$;

create function public.dicta_vocab_library_card(p_card_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner uuid := public.dicta_vocab_library_owner(); result jsonb;
begin
  select public.dicta_vocab_library_row(c,s) into result
  from public.dicta_cards c join public.dicta_card_schedule s on (s.user_id,s.card_id)=(c.user_id,c.id)
  where c.user_id=owner and c.id=p_card_id and c.deleted_at is null;
  return result;
end $$;

create function public.dicta_vocab_library_context(p_today date default current_date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner uuid := public.dicta_vocab_library_owner(); today date := coalesce(p_today,current_date);
begin
  return (
    with active_cards as materialized (
      select c.id,s.level,(s.due is null or s.due<=today) as due
      from public.dicta_cards c join public.dicta_card_schedule s on (s.user_id,s.card_id)=(c.user_id,c.id)
      where c.user_id=owner and c.deleted_at is null
    ), deck_counts as (
      select dc.deck_id,count(*) as cards,count(*) filter(where c.due) as due,
        count(*) filter(where c.level=1) as level_1,count(*) filter(where c.level=2) as level_2,
        count(*) filter(where c.level=3) as level_3,count(*) filter(where c.level=4) as level_4,
        count(*) filter(where c.level=5) as level_5
      from public.dicta_deck_cards dc join active_cards c on c.id=dc.card_id
      where dc.user_id=owner group by dc.deck_id
    )
    select jsonb_build_object(
      'decks',coalesce((
        select jsonb_agg(jsonb_build_object(
          'id',d.id,'name',d.name,'kind',d.kind,'sortOrder',d.sort_order,'version',d.version,
          'cardCount',coalesce(n.cards,0),'dueCount',coalesce(n.due,0),
          'levels',jsonb_build_array(coalesce(n.level_1,0),coalesce(n.level_2,0),coalesce(n.level_3,0),coalesce(n.level_4,0),coalesce(n.level_5,0))
        ) order by (d.kind='system') desc,d.sort_order,public.dicta_vocab_key(d.name),d.id)
        from public.dicta_decks d left join deck_counts n on n.deck_id=d.id
        where d.user_id=owner and d.deleted_at is null
      ),'[]'::jsonb),
      'cardCount',count(*),'dueCount',count(*) filter(where due)
    ) from active_cards
  );
end $$;

create function public.dicta_vocab_library_page(
  p_query text default null,p_deck uuid default null,p_level integer default null,
  p_due text default 'all',p_missing text default 'all',p_after text default null,
  p_today date default current_date
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner uuid := public.dicta_vocab_library_owner();
  today date := coalesce(p_today,current_date);
  query text := public.dicta_vocab_library_fold(coalesce(p_query,''));
  query_grams text[] := public.dicta_vocab_library_grams(query);
  due_filter text := coalesce(p_due,'all');
  missing_filter text := coalesce(p_missing,'all');
begin
  if char_length(coalesce(p_query,''))>400 or p_level not between 1 and 5
    or due_filter not in ('all','due','future') or missing_filter not in ('all','any','meaning','family','prepositions')
    or char_length(p_after)>150 then raise invalid_parameter_value using message='DICTA_VOCAB_FILTER'; end if;
  return (
    with matches as not materialized (
      select c.id
      from public.dicta_cards c join public.dicta_card_schedule s on (s.user_id,s.card_id)=(c.user_id,c.id)
      where c.user_id=owner and c.deleted_at is null
        and (p_deck is null or exists(
          select 1 from public.dicta_deck_cards dc join public.dicta_decks d on (d.user_id,d.id)=(dc.user_id,dc.deck_id)
          where dc.user_id=owner and dc.deck_id=p_deck and dc.card_id=c.id and d.deleted_at is null
        ))
        and (p_level is null or s.level=p_level)
        and (due_filter='all' or (due_filter='due' and (s.due is null or s.due<=today)) or (due_filter='future' and s.due>today))
        and (missing_filter='all'
          or (missing_filter in ('any','meaning') and public.dicta_vocab_key(c.meaning)='')
          or (missing_filter in ('any','family') and coalesce(c.family,'[]'::jsonb)='[]'::jsonb)
          or (missing_filter in ('any','prepositions') and coalesce(c.prepositions,'[]'::jsonb)='[]'::jsonb))
        and (query='' or (
          (cardinality(query_grams)=0 or public.dicta_vocab_library_grams(public.dicta_vocab_library_search_text(c.headword,c.meaning)) @> query_grams)
          and strpos(public.dicta_vocab_library_search_text(c.headword,c.meaning),query)>0
        ))
    ), candidates as materialized (
      select id from matches where p_after is null or id>p_after order by id limit 51
    ), page_cards as (
      select id from candidates order by id limit 50
    )
    select jsonb_build_object(
      'cards',coalesce(jsonb_agg(public.dicta_vocab_library_row(c,s) order by c.id),'[]'::jsonb),
      'total',(select count(*) from matches),
      'next',case when (select count(*) from candidates)>50 then max(c.id) end
    ) from page_cards p
    join public.dicta_cards c on c.user_id=owner and c.id=p.id
    join public.dicta_card_schedule s on (s.user_id,s.card_id)=(c.user_id,c.id)
  );
end $$;

-- Use the same identity expressions as the Phase 1 unique index.
create function public.dicta_vocab_library_match(p_owner uuid,p_value jsonb,p_exclude text default null)
returns text language sql stable set search_path='' as $$
  select c.id from public.dicta_cards c
  where c.user_id=p_owner and c.deleted_at is null and c.id is distinct from p_exclude
    and public.dicta_vocab_key(c.headword)=public.dicta_vocab_key(p_value->>'word')
    and public.dicta_vocab_key(coalesce(nullif(c.part_of_speech,''),nullif(c.kind,''),
      case when strpos(public.dicta_vocab_key(c.headword),' ')>0 then 'phrase' else 'word' end))
      =public.dicta_vocab_key(coalesce(nullif(p_value->>'partOfSpeech',''),nullif(p_value->>'kind',''),
        case when strpos(public.dicta_vocab_key(p_value->>'word'),' ')>0 then 'phrase' else 'word' end))
    and public.dicta_vocab_key(c.meaning)=public.dicta_vocab_key(coalesce(p_value->>'note',''))
$$;

create function public.dicta_vocab_library_duplicates(p_cards jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner uuid := public.dicta_vocab_library_owner();
begin
  if jsonb_typeof(p_cards) is distinct from 'array' then
    raise invalid_parameter_value using message='DICTA_VOCAB_BATCH';
  end if;
  if jsonb_array_length(p_cards)>200 or octet_length(p_cards::text)>2000000 then
    raise invalid_parameter_value using message='DICTA_VOCAB_BATCH';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('duplicateId',m.id,'similarId',s.id) order by x.i),'[]'::jsonb)
    from jsonb_array_elements(p_cards) with ordinality x(item,i)
    cross join lateral (
      select coalesce(x.item->'value',x.item) as content,coalesce(x.item->>'cardId',x.item->>'id') as excluded
    ) p
    cross join lateral (
      select public.dicta_vocab_library_match(owner,p.content,p.excluded) as id
    ) m
    left join lateral (
      select c.id from public.dicta_cards c
      where m.id is null and c.user_id=owner and c.deleted_at is null and c.id is distinct from p.excluded
        and public.dicta_vocab_key(c.headword)=public.dicta_vocab_key(p.content->>'word')
      order by c.id limit 1
    ) s on true
  );
end $$;

create function public.dicta_vocab_library_deck_write(p_owner uuid,p_fallback uuid,p_op jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
  deck uuid := (p_op->>'deckId')::uuid;
  op_kind text := p_op->>'kind';
  base_version integer := (p_op->>'version')::integer;
  payload jsonb := p_op->'value';
  deck_name text;
  deck_order integer;
  row_version integer;
  affected integer;
  moved_at timestamptz;
begin
  if deck is null then raise invalid_parameter_value; end if;
  if deck=p_fallback then return jsonb_build_object('status','conflict'); end if;
  if op_kind in ('deck-create','deck-edit') then
    if jsonb_typeof(payload) is distinct from 'object' then raise invalid_parameter_value; end if;
    if op_kind='deck-create' or payload ? 'name' then
      if not public.dicta_vocab_text(payload,'name',60,true) then raise invalid_parameter_value; end if;
      deck_name := btrim(payload->>'name');
      if public.dicta_vocab_key(deck_name)=public.dicta_vocab_key('Chưa phân loại') then
        return jsonb_build_object('status','duplicate');
      end if;
    end if;
    if payload ? 'sortOrder' then
      if jsonb_typeof(payload->'sortOrder') is distinct from 'number' then raise invalid_parameter_value; end if;
      deck_order := (payload->>'sortOrder')::integer;
    end if;
  end if;

  case op_kind
    when 'deck-create' then
      if exists(select 1 from public.dicta_decks d where d.user_id=p_owner and d.id=deck) then
        return jsonb_build_object('status','conflict');
      end if;
      if (select count(*) from public.dicta_decks d where d.user_id=p_owner and d.deleted_at is null)
        >= (select decks from public.dicta_vocab_limits()) then
        return jsonb_build_object('status','deck_limit');
      end if;
      insert into public.dicta_decks(user_id,id,name,kind,sort_order)
        values(p_owner,deck,deck_name,'user',coalesce(deck_order,0)) returning version into row_version;
    when 'deck-edit' then
      update public.dicta_decks d set name=coalesce(deck_name,d.name),sort_order=coalesce(deck_order,d.sort_order),
        updated_at=now(),version=d.version+1
      where d.user_id=p_owner and d.id=deck and d.kind='user' and d.deleted_at is null and d.version=base_version
      returning d.version into row_version;
    when 'deck-delete' then
      update public.dicta_decks d set deleted_at=now(),updated_at=now(),version=d.version+1
      where d.user_id=p_owner and d.id=deck and d.kind='user' and d.deleted_at is null and d.version=base_version
      returning d.version into row_version;
      if found then
        moved_at := clock_timestamp();
        insert into public.dicta_vocab_removed_memberships(user_id,deck_id,card_id,added_at,fallback_added_at)
        select dc.user_id,dc.deck_id,dc.card_id,dc.added_at,
          case when not exists (
            select 1 from public.dicta_deck_cards other
            where other.user_id=p_owner and other.card_id=dc.card_id and other.deck_id<>deck
          ) then moved_at end
        from public.dicta_deck_cards dc where dc.user_id=p_owner and dc.deck_id=deck;
        delete from public.dicta_deck_cards dc where dc.user_id=p_owner and dc.deck_id=deck;
        insert into public.dicta_deck_cards(user_id,deck_id,card_id,added_at)
        select p_owner,p_fallback,m.card_id,m.fallback_added_at from public.dicta_vocab_removed_memberships m
        where m.user_id=p_owner and m.deck_id=deck and m.fallback_added_at is not null;
        select count(*) into affected from public.dicta_vocab_removed_memberships m
        join public.dicta_cards c on (c.user_id,c.id)=(m.user_id,m.card_id)
        where m.user_id=p_owner and m.deck_id=deck and c.deleted_at is null;
      end if;
    when 'deck-restore' then
      if (select count(*) from public.dicta_decks d where d.user_id=p_owner and d.deleted_at is null)
        >= (select decks from public.dicta_vocab_limits()) then
        return jsonb_build_object('status','deck_limit');
      end if;
      update public.dicta_decks d set deleted_at=null,updated_at=now(),version=d.version+1
      where d.user_id=p_owner and d.id=deck and d.kind='user' and d.deleted_at is not null and d.version=base_version
      returning d.version into row_version;
      if found then
        insert into public.dicta_deck_cards(user_id,deck_id,card_id,added_at)
        select m.user_id,m.deck_id,m.card_id,m.added_at from public.dicta_vocab_removed_memberships m
        where m.user_id=p_owner and m.deck_id=deck;
        delete from public.dicta_deck_cards dc using public.dicta_vocab_removed_memberships m
        where m.user_id=p_owner and m.deck_id=deck and dc.user_id=p_owner and dc.deck_id=p_fallback
          and dc.card_id=m.card_id and dc.added_at=m.fallback_added_at;
        delete from public.dicta_vocab_removed_memberships m where m.user_id=p_owner and m.deck_id=deck;
      end if;
  end case;
  if row_version is null then return jsonb_build_object('status','conflict'); end if;
  return jsonb_strip_nulls(jsonb_build_object('status','saved','version',row_version,'affected',affected));
end $$;

create function public.dicta_vocab_library_fill(p_current jsonb,p_incoming jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare content jsonb := p_current; field text;
begin
  foreach field in array array['note','context','kind','partOfSpeech','source','lessonId','topic','family','prepositions'] loop
    if (coalesce(public.dicta_vocab_key(p_current->>field),'')='' or p_current->field='[]'::jsonb)
      and coalesce(public.dicta_vocab_key(p_incoming->>field),'')<>'' and p_incoming->field<>'[]'::jsonb then
      content := jsonb_set(content,array[field],p_incoming->field);
    end if;
  end loop;
  return content;
end $$;

create function public.dicta_vocab_library_apply(p_ops jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner uuid := auth.uid();
  fallback uuid;
  op jsonb;
  op_id uuid;
  op_kind text;
  card text;
  payload jsonb;
  content jsonb;
  timing jsonb;
  current_content jsonb;
  filled_content jsonb;
  result_card text;
  existing public.dicta_cards;
  base_version integer;
  row_version integer;
  card_count integer;
  targets uuid[];
  to_deck uuid;
  from_deck uuid;
  topic_deck uuid;
  status text;
  receipt jsonb;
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
  fallback := public.dicta_vocab_deck(owner,null);

  for op in select value from jsonb_array_elements(p_ops) loop
    op_id := (op->>'id')::uuid;
    if op_id is null then raise invalid_parameter_value using message='DICTA_VOCAB_OPERATION_ID'; end if;
    select r.result into receipt from public.dicta_vocab_receipts r where r.user_id=owner and r.operation_id=op_id;
    if found then response := response || jsonb_build_array(receipt); continue; end if;

    op_kind := op->>'kind';
    card := op->>'cardId';
    payload := op->'value';
    row_version := null;
    result_card := null;
    status := 'conflict';
    begin
      if op ? 'dependsOn' and not exists (
        select 1 from public.dicta_vocab_receipts r where r.user_id=owner and r.operation_id=(op->>'dependsOn')::uuid
          and r.result->>'status' in ('saved','existing')
      ) then
        status := 'conflict';
      elsif op_kind in ('deck-create','deck-edit','deck-delete','deck-restore') then
        receipt := public.dicta_vocab_library_deck_write(owner,fallback,op) || jsonb_build_object('id',op_id);
      elsif op_kind in ('schedule','delete','restore','link','unlink') then
        -- These operations already apply the right CAS and account rules in Phase 1.
        receipt := public.dicta_vocab_apply(jsonb_build_array(op-'dependsOn'))->0;
      elsif op_kind in ('create','content','import','move') then
        if not public.dicta_vocab_text(op,'cardId',150,true) or card in ('__proto__','constructor','prototype') then
          raise invalid_parameter_value;
        end if;
        if op_kind='move' then
          to_deck := (op->>'deckId')::uuid;
          from_deck := (op->>'fromDeckId')::uuid;
          if exists(select 1 from public.dicta_cards c where c.user_id=owner and c.id=card and c.deleted_at is null)
            and exists(select 1 from public.dicta_decks d where d.user_id=owner and d.id=to_deck and d.deleted_at is null)
            and exists(select 1 from public.dicta_deck_cards dc where dc.user_id=owner and dc.deck_id=from_deck and dc.card_id=card)
          then
            insert into public.dicta_deck_cards(user_id,deck_id,card_id) values(owner,to_deck,card) on conflict do nothing;
            if from_deck<>to_deck then
              delete from public.dicta_deck_cards dc where dc.user_id=owner and dc.deck_id=from_deck and dc.card_id=card;
            end if;
            status := 'saved'; result_card := card;
          end if;
        else
          targets := null;
          if op ? 'deckIds' then
            if jsonb_typeof(op->'deckIds') is distinct from 'array' then raise invalid_parameter_value; end if;
            if jsonb_array_length(op->'deckIds')>(select decks from public.dicta_vocab_limits()) then raise invalid_parameter_value; end if;
            select array_agg(distinct v::uuid) into targets from jsonb_array_elements_text(op->'deckIds') v;
          end if;
          if op_kind in ('create','import') or op ? 'deckIds' then
            targets := coalesce(targets,array[fallback]);
          end if;
          if not exists(
            select 1 from unnest(targets) t(id)
            where not exists(select 1 from public.dicta_decks d where d.user_id=owner and d.id=t.id and d.deleted_at is null)
          ) then
            base_version := (op->>'version')::integer;
            content := public.dicta_vocab_prepare(payload);
            if content->>'kind' not in ('','word','phrase','collocation','phrasal')
              or (content->'family'<>'null'::jsonb and not public.dicta_vocab_details(content->'family',true))
              or (content->'prepositions'<>'null'::jsonb and not public.dicta_vocab_details(content->'prepositions',false))
              then raise invalid_parameter_value; end if;
            if op_kind in ('create','import') and not (op ? 'deckIds')
              and public.dicta_vocab_key(content->>'topic') not in ('','chưa phân loại') then
              select d.id into topic_deck from public.dicta_decks d
              where d.user_id=owner and d.kind='user' and d.deleted_at is null
                and public.dicta_vocab_key(d.name)=public.dicta_vocab_key(content->>'topic');
              targets := array[coalesce(topic_deck,public.dicta_vocab_deck(owner,content->>'topic'))];
            end if;
            if op_kind='content' and not exists(select 1 from public.dicta_cards c
              where c.user_id=owner and c.id=card and c.version=base_version and c.deleted_at is null) then
              status := 'conflict';
            else
              result_card := public.dicta_vocab_library_match(owner,content,case when op_kind='content' then card end);
              if result_card is not null then
                if op_kind='import' then
                  if op->'fillMissing'='true'::jsonb then
                    select c.* into strict existing from public.dicta_cards c where c.user_id=owner and c.id=result_card;
                    current_content := public.dicta_vocab_card_content(existing);
                    filled_content := public.dicta_vocab_library_fill(current_content,content);
                    if filled_content is distinct from current_content then
                      perform public.dicta_vocab_write_content(owner,result_card,filled_content,existing.version);
                      row_version := existing.version+1;
                    end if;
                  end if;
                  status := 'existing';
                else
                  status := 'duplicate';
                end if;
              elsif op_kind='content' then
                perform public.dicta_vocab_write_content(owner,card,content,base_version);
                row_version := base_version+1; result_card := card; status := 'saved';
              elsif op_kind='import' or not exists(select 1 from public.dicta_cards c where c.user_id=owner and c.id=card) then
                if card_count is null then card_count := (select count(*) from public.dicta_cards c where c.user_id=owner); end if;
                if card_count >= (select cards from public.dicta_vocab_limits()) then
                  raise check_violation using message='DICTA_CARD_LIMIT';
                end if;
                if op_kind='import' and op->'preserveSchedule' is distinct from 'true'::jsonb then
                  payload := payload-array['level','stage','lastReviewed'];
                end if;
                if op_kind='import' and exists(select 1 from public.dicta_cards c where c.user_id=owner and c.id=card) then
                  card := gen_random_uuid()::text;
                end if;
                timing := public.dicta_vocab_schedule(payload);
                perform public.dicta_vocab_write_content(owner,card,content,null);
                perform public.dicta_vocab_write_schedule(owner,card,timing,null);
                row_version := 1; result_card := card; status := 'saved';
              end if;

              if status in ('saved','existing') and targets is not null then
                insert into public.dicta_deck_cards(user_id,deck_id,card_id)
                select owner,t.id,result_card from unnest(targets) t(id) on conflict do nothing;
                if op_kind='content' then
                  delete from public.dicta_deck_cards dc
                  where dc.user_id=owner and dc.card_id=card and dc.deck_id<>all(targets);
                end if;
              end if;
              if status='saved' and op_kind in ('create','import') then card_count := card_count+1; end if;
            end if;
          end if;
        end if;
      else
        status := 'invalid';
      end if;
    exception
      when unique_violation then status := 'duplicate'; row_version := null; result_card := null;
      when check_violation then
        status := case sqlerrm when 'DICTA_CARD_LIMIT' then 'limit' when 'DICTA_DECK_LIMIT' then 'deck_limit' else 'invalid' end;
        row_version := null; result_card := null;
      when data_exception or not_null_violation then status := 'invalid'; row_version := null; result_card := null;
    end;
    receipt := coalesce(receipt,jsonb_strip_nulls(jsonb_build_object('id',op_id,'status',status,'version',row_version,'cardId',result_card)));
    insert into public.dicta_vocab_receipts(user_id,operation_id,result) values(owner,op_id,receipt) on conflict do nothing;
    response := response || jsonb_build_array(receipt);
  end loop;
  return response;
end $$;

revoke all on function public.dicta_vocab_library_fold(text),public.dicta_vocab_library_search_text(text,text),
  public.dicta_vocab_library_grams(text),public.dicta_vocab_library_owner(),
  public.dicta_vocab_library_row(public.dicta_cards,public.dicta_card_schedule),
  public.dicta_vocab_library_match(uuid,jsonb,text),public.dicta_vocab_library_deck_write(uuid,uuid,jsonb),
  public.dicta_vocab_library_fill(jsonb,jsonb),public.dicta_vocab_library_card(text),
  public.dicta_vocab_library_context(date),public.dicta_vocab_library_page(text,uuid,integer,text,text,text,date),
  public.dicta_vocab_library_duplicates(jsonb),public.dicta_vocab_library_apply(jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.dicta_vocab_library_card(text),public.dicta_vocab_library_context(date),
  public.dicta_vocab_library_page(text,uuid,integer,text,text,text,date),
  public.dicta_vocab_library_duplicates(jsonb),public.dicta_vocab_library_apply(jsonb) to authenticated;

commit;
