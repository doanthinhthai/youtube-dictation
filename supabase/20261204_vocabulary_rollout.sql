begin;

create table public.dicta_vocab_merge_plans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source_checksum text not null,
  selections jsonb not null,
  projected_words jsonb not null,
  extra_topics jsonb not null,
  staged_at timestamptz not null default now()
);
alter table public.dicta_vocab_merge_plans enable row level security;
revoke all on public.dicta_vocab_merge_plans from public,anon,authenticated,service_role;

-- Return one database snapshot, including deleted records and the frozen legacy source.
create function public.dicta_vocab_snapshot(p_user uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'format','dicta-vocabulary','version',1,'exportedAt',statement_timestamp(),'accountId',u.id,
    'mode',case m.active when true then 'rows' when false then 'rollback' else 'legacy' end,
    'legacyWords',s.value->'words','sourceChecksum',md5(coalesce(s.value->'words','[]')::text),
    'cards',coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from public.dicta_cards c where c.user_id=u.id),'[]'),
    'decks',coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from public.dicta_decks d where d.user_id=u.id),'[]'),
    'memberships',coalesce((select jsonb_agg(to_jsonb(l) order by l.deck_id,l.card_id) from public.dicta_deck_cards l where l.user_id=u.id),'[]'),
    'schedules',coalesce((select jsonb_agg(to_jsonb(t) order by t.card_id) from public.dicta_card_schedule t where t.user_id=u.id),'[]'),
    'migration',to_jsonb(m),'mergePlan',to_jsonb(p))
  from auth.users u
  left join public.dicta_online_state s on s.user_id=u.id
  left join public.dicta_vocab_migrations m on m.user_id=u.id
  left join public.dicta_vocab_merge_plans p on p.user_id=u.id
  where u.id=p_user
$$;

create function public.dicta_vocab_export() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  return public.dicta_vocab_snapshot(auth.uid());
end $$;

-- Use the Phase 1 validators and the same key as dicta_cards_identity.
create function public.dicta_vocab_rollout_check(p_card jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare content jsonb; timing jsonb; identity jsonb; density integer := 0;
begin
  if not public.dicta_vocab_text(p_card,'id',150,true)
    or (p_card->>'id') in ('__proto__','constructor','prototype') then
    return jsonb_build_object('reason','Mã thẻ thiếu hoặc không hợp lệ');
  end if;
  content := public.dicta_vocab_prepare(p_card);
  if content->>'kind' not in ('','word','phrase','collocation','phrasal') then
    return jsonb_build_object('reason','Dạng từ không hợp lệ');
  end if;
  if not public.dicta_vocab_text(p_card,'deletedAt',80) then
    return jsonb_build_object('reason','Ngày xóa phải là chuỗi ngày giờ');
  end if;
  perform (p_card->>'deletedAt')::timestamptz;

  if p_card->>'deletedAt' is null then
    identity := jsonb_build_array(public.dicta_vocab_key(content->>'word'),
      public.dicta_vocab_key(coalesce(nullif(content->>'partOfSpeech',''),nullif(content->>'kind',''),
        case when strpos(public.dicta_vocab_key(content->>'word'),' ')>0 then 'phrase' else 'word' end)),
      public.dicta_vocab_key(content->>'note'));
  end if;
  timing := public.dicta_vocab_schedule(p_card);
  if content->>'family' is not null then
    if not public.dicta_vocab_details(content->'family',true) then
      return jsonb_build_object('identity',identity,'level',timing->'level','due',timing->'due','reason','Họ từ sai cấu trúc hoặc vượt 8 mục');
    end if;
    density := density + jsonb_array_length(content->'family');
  end if;
  if content->>'prepositions' is not null then
    if not public.dicta_vocab_details(content->'prepositions',false) then
      return jsonb_build_object('identity',identity,'level',timing->'level','due',timing->'due','reason','Mẫu giới từ sai cấu trúc hoặc vượt 8 mục');
    end if;
    density := density + jsonb_array_length(content->'prepositions');
  end if;
  density := density + (public.dicta_vocab_key(content->>'context')<>'')::integer;
  return jsonb_build_object('identity',identity,'score',density,'level',timing->'level','due',timing->'due');
exception
  when invalid_parameter_value then return jsonb_build_object('identity',identity,'reason',sqlerrm);
  when datetime_field_overflow or invalid_datetime_format then
    return jsonb_build_object('identity',identity,'reason','Ngày ôn, ngày đã ôn hoặc ngày xóa không hợp lệ');
  when data_exception then return jsonb_build_object('identity',identity,'reason','Kiểu dữ liệu hoặc số ngoài giới hạn');
end $$;

create function public.dicta_vocab_rollout_inspect(p_words jsonb,p_extra_topics jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
declare failures jsonb; groups jsonb; deck_total integer; problems jsonb := '[]';
begin
  if jsonb_typeof(p_words) is distinct from 'array' then
    return jsonb_build_object('cardCount',null,'invalidCards','[]'::jsonb,'duplicateGroups','[]'::jsonb,
      'blockers',jsonb_build_array('value.words phải là mảng JSON'),'canMigrate',false);
  end if;
  with checked as materialized (
    select ordinal,card,public.dicta_vocab_rollout_check(card) as result
    from jsonb_array_elements(p_words) with ordinality as src(card,ordinal)
  ), id_counts as (
    select card->>'id' as id,count(*) as total from checked
    where jsonb_typeof(card->'id')='string' group by card->>'id'
  ), invalid as (
    select ordinal,card,coalesce(result->>'reason','Mã thẻ xuất hiện nhiều lần') as reason
    from checked left join id_counts on id=card->>'id' where result ? 'reason' or total>1
  ), duplicates as (
    select result->'identity' as identity,min(ordinal) as first_ordinal,
      jsonb_agg(jsonb_build_object('ordinal',ordinal,'id',card->>'id','data',card,
        'level',result->'level','due',result->'due','score',result->'score','reason',result->'reason') order by ordinal) as members,
      (array_agg(ordinal order by (result->>'score')::integer desc nulls last,
        (result->>'level')::integer desc nulls last,ordinal))[1] as winner
    from checked where result->>'identity' is not null group by result->'identity' having count(*)>1
  ), titles as (
    select public.dicta_vocab_key(card->>'topic') as title from checked
    where result->>'reason' is null and jsonb_typeof(card->'topic')='string'
    union
    select public.dicta_vocab_key(title) from jsonb_each(p_extra_topics) as item
    cross join lateral jsonb_array_elements_text(item.value) as titles(title)
  )
  select
    coalesce((select jsonb_agg(to_jsonb(i) order by i.ordinal) from invalid i),'[]'),
    coalesce((select jsonb_agg(jsonb_build_object('group',first_ordinal::text,'identity',identity,'cards',members,
      'winnerOrdinal',winner) order by first_ordinal) from duplicates),'[]'),
    1 + (select count(*)::integer from titles where title<>'')
  into failures,groups,deck_total;
  if jsonb_array_length(p_words)>(select cards from public.dicta_vocab_limits()) then
    problems := problems || to_jsonb('Vượt giới hạn số thẻ'::text);
  end if;
  if deck_total>(select decks from public.dicta_vocab_limits()) then
    problems := problems || to_jsonb('Vượt giới hạn số bộ, gồm cả Chưa phân loại'::text);
  end if;
  return jsonb_build_object('cardCount',jsonb_array_length(p_words),'deckCount',deck_total,
    'invalidCards',failures,'duplicateGroups',groups,'blockers',problems,
    'canMigrate',failures='[]' and groups='[]' and problems='[]');
end $$;

create function public.dicta_vocab_rollout_collect(p_members jsonb,p_winner bigint,p_field text) returns jsonb
language sql set search_path='' as $$
  select jsonb_agg(value order by member_priority,ordinal,position) from (
    select distinct on (value) value,(member->>'ordinal')::bigint as ordinal, position,
      ((member->>'ordinal')::bigint<>p_winner)::integer as member_priority
    from jsonb_array_elements(p_members) as source(member)
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(member->'data'->p_field)='array' then member->'data'->p_field else '[]' end
    ) with ordinality as items(value,position)
    order by value,member_priority,ordinal,position
  ) unique_items
$$;

create function public.dicta_vocab_rollout_build(p_words jsonb,p_selections jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
  report jsonb := public.dicta_vocab_rollout_inspect(p_words); groups jsonb := '[]'; g jsonb; members jsonb;
  selection jsonb := '{}'; winner bigint; kept jsonb; id text; field text; combined jsonb;
  extras jsonb := '{}'; replacements jsonb := '{}'; removed bigint[] := '{}'; projected jsonb := p_words;
begin
  if jsonb_typeof(p_selections) is distinct from 'object' then
    raise invalid_parameter_value using message='DICTA_MERGE_SELECTIONS_OBJECT';
  end if;
  for g in select value from jsonb_array_elements(report->'duplicateGroups') loop
    if p_selections ? (g->>'group') and
      (jsonb_typeof(p_selections->(g->>'group')) is distinct from 'number'
        or p_selections->>(g->>'group') !~ '^[1-9][0-9]{0,8}$') then
      raise invalid_parameter_value using message='DICTA_MERGE_SELECTION_ORDINAL';
    end if;
    winner := coalesce((p_selections->>(g->>'group'))::bigint,(g->>'winnerOrdinal')::bigint);
    members := g->'cards';
    select member->'data' into kept from jsonb_array_elements(members) as items(member)
      where (member->>'ordinal')::bigint=winner;
    if not found then raise invalid_parameter_value using message='DICTA_MERGE_WINNER_OUTSIDE_GROUP'; end if;
    id := kept->>'id';
    selection := selection || jsonb_build_object(g->>'group',winner);
    select jsonb_agg(member || jsonb_build_object('mergeInto',id,'keep',((member->>'ordinal')::bigint=winner))
      order by (member->>'ordinal')::bigint) into members from jsonb_array_elements(members) as items(member);
    groups := groups || jsonb_build_array(g || jsonb_build_object('cards',members,'winnerOrdinal',winner,'winnerId',id));
    -- Do not silently absorb an invalid payload into a valid card.
    if exists(select 1 from jsonb_array_elements(members) as items(member) where member->>'reason' is not null) then
      continue;
    end if;
    foreach field in array array['family','prepositions'] loop
      combined := public.dicta_vocab_rollout_collect(members,winner,field);
      if combined is not null then kept := jsonb_set(kept,array[field],combined,true); end if;
    end loop;
    foreach field in array array['context','source','lessonId'] loop
      if coalesce(public.dicta_vocab_key(kept->>field),'')='' then
        select member->'data'->field into combined from jsonb_array_elements(members) as items(member)
          where coalesce(public.dicta_vocab_key(member->'data'->>field),'')<>''
          order by (member->>'ordinal')::bigint limit 1;
        if found then kept := jsonb_set(kept,array[field],combined,true); end if;
      end if;
    end loop;
    select jsonb_agg(topic order by topic_key) into combined from (
      select distinct on (topic_key) member->'data'->>'topic' as topic,
        coalesce(public.dicta_vocab_key(member->'data'->>'topic'),'') as topic_key
      from jsonb_array_elements(members) as items(member)
      order by topic_key,((member->>'ordinal')::bigint<>winner),(member->>'ordinal')::bigint
    ) as titles;
    extras := extras || jsonb_build_object(id,combined);
    replacements := replacements || jsonb_build_object(winner::text,kept);
    removed := removed || array(select (member->>'ordinal')::bigint from jsonb_array_elements(members) as items(member)
      where (member->>'ordinal')::bigint<>winner);
  end loop;
  if exists(select 1 from jsonb_object_keys(p_selections) as selected(key) where not (selection ? key)) then
    raise invalid_parameter_value using message='DICTA_MERGE_UNKNOWN_GROUP';
  end if;
  if cardinality(removed)>0 then
    select coalesce(jsonb_agg(coalesce(replacements->ordinal::text,card) order by ordinal),'[]')
      into projected from jsonb_array_elements(p_words) with ordinality as src(card,ordinal)
      where not (ordinal=any(removed));
  end if;
  return jsonb_build_object('report',report || jsonb_build_object('duplicateGroups',groups,'selections',selection),
    'checked',public.dicta_vocab_rollout_inspect(projected,extras),'words',projected,'topics',extras);
end $$;

create function public.dicta_vocab_rollout_report(p_user uuid,p_selections jsonb default '{}') returns jsonb
language plpgsql stable set search_path='' as $$
declare
  source jsonb; staged public.dicta_vocab_merge_plans; plan jsonb; checked jsonb; rollout_state text;
begin
  if not exists(select 1 from auth.users where id=p_user) then raise no_data_found using message='DICTA_ACCOUNT_NOT_FOUND'; end if;
  select case active when true then 'rows' else 'rollback' end into rollout_state
    from public.dicta_vocab_migrations where user_id=p_user;
  select value->'words' into source from public.dicta_online_state where user_id=p_user;
  source := coalesce(source,'[]');
  select * into staged from public.dicta_vocab_merge_plans where user_id=p_user;
  plan := public.dicta_vocab_rollout_build(source,p_selections);
  checked := plan->'checked';
  return plan->'report' || jsonb_build_object('accountId',p_user,'sourceChecksum',md5(source::text),
    'mode',coalesce(rollout_state,'legacy'),'afterMerge',checked,
    'planReady',rollout_state is null and (checked->>'canMigrate')::boolean and plan->'report'->'selections'<>'{}',
    'staged',staged.user_id is not null,'stagedSelections',staged.selections,
    'stagedStale',staged.user_id is not null and staged.source_checksum<>md5(source::text),
    'migrationReady',rollout_state is null and
      case when staged.user_id is null then (plan->'report'->>'canMigrate')::boolean else staged.source_checksum=md5(source::text) end);
end $$;

create function public.dicta_vocab_stage_merge(p_user uuid,p_expected text,p_selections jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare source jsonb; plan jsonb;
begin
  perform public.dicta_vocab_lock(p_user);
  if exists(select 1 from public.dicta_vocab_migrations where user_id=p_user) then
    raise object_not_in_prerequisite_state using message='DICTA_ALREADY_MIGRATED';
  end if;
  select value->'words' into source from public.dicta_online_state where user_id=p_user for update;
  if not found or p_expected is distinct from md5(coalesce(source,'[]')::text) then
    raise object_not_in_prerequisite_state using message='DICTA_MERGE_SOURCE_CHANGED';
  end if;
  plan := public.dicta_vocab_rollout_build(source,p_selections);
  if not (plan->'checked'->>'canMigrate')::boolean or plan->'report'->'selections'='{}'
    or p_selections is distinct from plan->'report'->'selections' then
    raise check_violation using message='DICTA_MERGE_PLAN_INCOMPLETE_OR_INVALID';
  end if;
  insert into public.dicta_vocab_merge_plans(user_id,source_checksum,selections,projected_words,extra_topics)
    values(p_user,p_expected,p_selections,plan->'words',plan->'topics')
    on conflict(user_id) do update set source_checksum=excluded.source_checksum,selections=excluded.selections,
      projected_words=excluded.projected_words,extra_topics=excluded.extra_topics,staged_at=now();
  return jsonb_build_object('accountId',p_user,'staged',true,'sourceChecksum',p_expected,
    'cardCount',plan->'checked'->'cardCount');
end $$;

create or replace function public.dicta_vocab_migrate(p_user uuid) returns integer
language plpgsql set search_path='' as $$
declare
  legacy jsonb; item jsonb; expected jsonb; stored jsonb; content jsonb; timing jsonb;
  card text; deck uuid; num_cards integer; deleted timestamptz;
  source_checksum text; staged public.dicta_vocab_merge_plans; topic jsonb; memberships integer := 0;
begin
  perform public.dicta_vocab_lock(p_user);
  select card_count into num_cards from public.dicta_vocab_migrations where user_id=p_user;
  if found then return num_cards; end if;
  insert into public.dicta_online_state(user_id,value) values(p_user,'{}') on conflict do nothing;
  select coalesce(value->'words','[]') into legacy from public.dicta_online_state where user_id=p_user for update;
  if jsonb_typeof(legacy) is distinct from 'array' then raise invalid_parameter_value using message='DICTA_LEGACY_WORDS_SHAPE'; end if;
  source_checksum := md5(legacy::text);
  select * into staged from public.dicta_vocab_merge_plans where user_id=p_user;
  if found then
    if staged.source_checksum is distinct from source_checksum then
      raise object_not_in_prerequisite_state using message='DICTA_MERGE_SOURCE_CHANGED';
    end if;
    legacy := staged.projected_words;
  end if;
  num_cards := jsonb_array_length(legacy);
  if num_cards>(select cards from public.dicta_vocab_limits()) then raise check_violation using message='DICTA_CARD_LIMIT'; end if;
  perform public.dicta_vocab_deck(p_user,null);
  for item in select value from jsonb_array_elements(legacy) loop
    if not public.dicta_vocab_text(item,'id',150,true) then raise invalid_parameter_value using message='DICTA_LEGACY_CARD_ID'; end if;
    card := item->>'id';
    content := public.dicta_vocab_prepare(item);
    timing := public.dicta_vocab_schedule(item);
    deleted := (item->>'deletedAt')::timestamptz;
    perform public.dicta_vocab_write_content(p_user,card,content,null,deleted);
    perform public.dicta_vocab_write_schedule(p_user,card,timing,null);
    for topic in select value from jsonb_array_elements(coalesce(staged.extra_topics->card,jsonb_build_array(content->>'topic'))) loop
      deck := public.dicta_vocab_deck(p_user,topic #>> '{}');
      insert into public.dicta_deck_cards(user_id,deck_id,card_id) values(p_user,deck,card);
      memberships := memberships+1;
    end loop;
    expected := content || timing || jsonb_build_object('deletedAt',deleted);
    select public.dicta_vocab_card_content(c) || public.dicta_vocab_card_timing(s) || jsonb_build_object('deletedAt',c.deleted_at)
      into stored from public.dicta_cards c join public.dicta_card_schedule s on (s.user_id,s.card_id)=(c.user_id,c.id)
      where c.user_id=p_user and c.id=card;
    if md5(expected::text) is distinct from md5(stored::text) or expected is distinct from stored then
      raise check_violation using message='DICTA_MIGRATION_CHECKSUM';
    end if;
  end loop;
  if (select count(*) from public.dicta_cards where user_id=p_user)<>num_cards
    or (select count(*) from public.dicta_card_schedule where user_id=p_user)<>num_cards
    or (select count(*) from public.dicta_deck_cards where user_id=p_user)<>memberships then
    raise check_violation using message='DICTA_MIGRATION_COUNT';
  end if;
  insert into public.dicta_vocab_migrations(user_id,card_count,checksum) values(p_user,num_cards,source_checksum);
  delete from public.dicta_vocab_merge_plans where user_id=p_user;
  return num_cards;
end $$;

revoke all on function public.dicta_vocab_snapshot(uuid),public.dicta_vocab_export(),
  public.dicta_vocab_rollout_check(jsonb),public.dicta_vocab_rollout_inspect(jsonb,jsonb),
  public.dicta_vocab_rollout_collect(jsonb,bigint,text),public.dicta_vocab_rollout_build(jsonb,jsonb),
  public.dicta_vocab_rollout_report(uuid,jsonb),public.dicta_vocab_stage_merge(uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.dicta_vocab_export() to authenticated;
commit;
