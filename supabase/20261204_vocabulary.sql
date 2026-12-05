begin;

create function public.dicta_vocab_key(text) returns text
language sql immutable strict set search_path='' as $$
  select lower(btrim(regexp_replace(translate(normalize($1, NFKC), '’‘', ''''''), '[[:space:]]+', ' ', 'g')))
$$;

create function public.dicta_vocab_text(item jsonb, field text, max_length integer, required boolean default false)
returns boolean language sql immutable set search_path='' as $$
  select case when item->field is null or item->field='null'::jsonb then not required
    else jsonb_typeof(item->field)='string' and char_length(item->>field)<=max_length
      and (not required or public.dicta_vocab_key(item->>field)<>'') end
$$;

create function public.dicta_vocab_details(items jsonb, is_family boolean) returns boolean
language plpgsql immutable set search_path='' as $$
declare item jsonb;
begin
  if jsonb_typeof(items) is distinct from 'array' then return false; end if;
  if jsonb_array_length(items)>8 then return false; end if;
  for item in select value from jsonb_array_elements(items) loop
    if jsonb_typeof(item)<>'object' then return false; end if;
    if is_family then
      if not (public.dicta_vocab_text(item,'word',80,true) and public.dicta_vocab_text(item,'note',300,true)
        and public.dicta_vocab_text(item,'part',40,true)
        and item - array['word','note','part']='{}'::jsonb) then return false; end if;
    else
      if not (public.dicta_vocab_text(item,'prompt',500,true) and strpos(item->>'prompt','___')>0
        and public.dicta_vocab_text(item,'answer',80,true)
        and public.dicta_vocab_text(item,'phrase',300) and public.dicta_vocab_text(item,'meaning',300)
        and item - array['prompt','answer','phrase','meaning']='{}'::jsonb) then return false; end if;
      if (item->>'phrase' is null) <> (item->>'meaning' is null) then return false; end if;
    end if;
  end loop;
  return true;
end $$;

create table public.dicta_cards (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (char_length(id) between 1 and 150 and id not in ('__proto__','constructor','prototype')),
  headword text not null check (char_length(headword)<=80 and public.dicta_vocab_key(headword)<>''),
  meaning text not null default '' check (char_length(meaning)<=300),
  example text not null default '' check (char_length(example)<=500),
  kind text not null default '' check (kind in ('','word','phrase','collocation','phrasal')),
  part_of_speech text not null default '' check (char_length(part_of_speech)<=40),
  source text check (char_length(source)<=100),
  lesson_id text check (char_length(lesson_id)<=150),
  topic text check (char_length(topic)<=60),
  family jsonb check (family is null or public.dicta_vocab_details(family,true)),
  prepositions jsonb check (prepositions is null or public.dicta_vocab_details(prepositions,false)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1 check (version>0),
  primary key(user_id,id)
);
create unique index dicta_cards_identity on public.dicta_cards (
  user_id, public.dicta_vocab_key(headword),
  public.dicta_vocab_key(coalesce(nullif(part_of_speech,''),nullif(kind,''),
    case when strpos(public.dicta_vocab_key(headword),' ')>0 then 'phrase' else 'word' end)),
  public.dicta_vocab_key(meaning)
) where deleted_at is null;
create index dicta_cards_search on public.dicta_cards using gin (
  to_tsvector('pg_catalog.simple', normalize(headword || ' ' || meaning, NFKC))
) where deleted_at is null;
create index dicta_cards_purge on public.dicta_cards (deleted_at) where deleted_at is not null;

create table public.dicta_decks (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null check(char_length(name)<=60 and public.dicta_vocab_key(name)<>''),
  parent_id uuid,
  kind text not null check(kind in ('user','system')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key(user_id,id),
  foreign key(user_id,parent_id) references public.dicta_decks(user_id,id),
  check (parent_id is distinct from id),
  check (kind <> 'system' or (parent_id is null and name='Chưa phân loại' and deleted_at is null))
);
create unique index dicta_decks_system on public.dicta_decks(user_id) where kind='system';
create unique index dicta_decks_root_name on public.dicta_decks(user_id,kind,public.dicta_vocab_key(name))
  where deleted_at is null and parent_id is null;

create table public.dicta_deck_cards (
  user_id uuid not null,
  deck_id uuid not null,
  card_id text not null,
  added_at timestamptz not null default now(),
  primary key(user_id,deck_id,card_id),
  foreign key(user_id,deck_id) references public.dicta_decks(user_id,id) on delete cascade,
  foreign key(user_id,card_id) references public.dicta_cards(user_id,id) on delete cascade
);
create index dicta_deck_cards_by_card on public.dicta_deck_cards(user_id,card_id);

create table public.dicta_card_schedule (
  user_id uuid not null,
  card_id text not null,
  level smallint not null default 1 check(level between 1 and 5),
  legacy_stage smallint check(legacy_stage is null or legacy_stage>=0),
  due date,
  last_reviewed date,
  updated_at timestamptz not null default now(),
  version integer not null default 1 check(version>0),
  primary key(user_id,card_id),
  foreign key(user_id,card_id) references public.dicta_cards(user_id,id) on delete cascade
);
create index dicta_card_schedule_due on public.dicta_card_schedule(user_id,due,card_id);

create table public.dicta_vocab_migrations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  card_count integer not null,
  checksum text not null,
  verified_at timestamptz not null default now()
);
create table public.dicta_vocab_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  result jsonb not null,
  primary key(user_id,operation_id)
);

do $$
declare table_name text;
begin
  foreach table_name in array array['dicta_cards','dicta_decks','dicta_deck_cards','dicta_card_schedule','dicta_vocab_migrations','dicta_vocab_receipts'] loop
    execute format('alter table public.%I enable row level security',table_name);
    execute format('revoke all on public.%I from public, anon, authenticated',table_name);
    execute format('create policy dicta_vocab_owner on public.%I for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()))',table_name);
    if table_name not in ('dicta_vocab_receipts','dicta_vocab_migrations') then
      execute format('grant select on public.%I to authenticated',table_name);
    end if;
  end loop;
end $$;

create function public.dicta_vocab_lock(p_user uuid) returns void
language sql set search_path='' as $$
  select pg_advisory_xact_lock(hashtextextended(p_user::text, 587113))
$$;

create function public.dicta_vocab_limits(out cards integer,out decks integer)
language sql immutable set search_path='' as $$ select 20000,200 $$;

create function public.dicta_vocab_deck(p_user uuid,p_topic text) returns uuid
language plpgsql set search_path='' as $$
declare chosen uuid; is_system boolean := coalesce(public.dicta_vocab_key(p_topic),'')='';
begin
  select id into chosen from public.dicta_decks
  where user_id=p_user and parent_id is null and deleted_at is null and
    (case when is_system then kind='system' else kind='user' and public.dicta_vocab_key(name)=public.dicta_vocab_key(p_topic) end);
  if found then return chosen; end if;
  if (select count(*) from public.dicta_decks where user_id=p_user)>=(select decks from public.dicta_vocab_limits()) then
    raise check_violation using message='DICTA_DECK_LIMIT';
  end if;
  insert into public.dicta_decks(user_id,name,kind) values
    (p_user,case when is_system then 'Chưa phân loại' else p_topic end,case when is_system then 'system' else 'user' end)
    returning id into chosen;
  return chosen;
end $$;

create function public.dicta_vocab_prepare(item jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare field record;
begin
  if jsonb_typeof(item) is distinct from 'object' then raise invalid_parameter_value using message='DICTA_CARD_SHAPE'; end if;
  for field in select * from (values ('word',80,true),('note',300,false),('context',500,false),
    ('kind',40,false),('partOfSpeech',40,false),('source',100,false),('lessonId',150,false),('topic',60,false)) as fields(key,limit_value,required)
  loop
    if not public.dicta_vocab_text(item,field.key,field.limit_value,field.required) then
      raise invalid_parameter_value using message='DICTA_CARD_FIELD_'||field.key;
    end if;
  end loop;
  return jsonb_build_object('word',item->>'word','note',coalesce(item->>'note',''),'context',coalesce(item->>'context',''),
    'kind',coalesce(item->>'kind',''),'partOfSpeech',coalesce(item->>'partOfSpeech',''),
    'source',item->>'source','lessonId',item->>'lessonId','topic',item->>'topic',
    'family',item->'family','prepositions',item->'prepositions');
end $$;

create function public.dicta_vocab_schedule(item jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare field text;
begin
  if jsonb_typeof(item) is distinct from 'object' then raise invalid_parameter_value using message='DICTA_SCHEDULE_SHAPE'; end if;
  foreach field in array array['level','stage'] loop
    if item->>field is not null and (item->>field !~ '^[0-9]{1,5}$' or jsonb_typeof(item->field) not in ('number','string')) then
      raise invalid_parameter_value using message='DICTA_SCHEDULE_LEVEL';
    end if;
  end loop;
  foreach field in array array['due','lastReviewed'] loop
    if item->>field not in ('') and item->>field !~ '^\d{4}-\d{2}-\d{2}$' then
      raise invalid_parameter_value using message='DICTA_SCHEDULE_DATE';
    end if;
  end loop;
  return jsonb_build_object('level', greatest(1,least(5,coalesce((item->>'level')::integer,(item->>'stage')::integer,1))),
    'stage',(item->>'stage')::smallint,'due',nullif(item->>'due','')::date,'lastReviewed',nullif(item->>'lastReviewed','')::date);
end $$;

create function public.dicta_vocab_card_content(c public.dicta_cards) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('word',c.headword,'note',c.meaning,'context',c.example,'kind',c.kind,'partOfSpeech',c.part_of_speech,
    'source',c.source,'lessonId',c.lesson_id,'topic',c.topic,'family',c.family,'prepositions',c.prepositions)
$$;

create function public.dicta_vocab_card_timing(s public.dicta_card_schedule) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('level',s.level,'stage',s.legacy_stage,'due',s.due,'lastReviewed',s.last_reviewed)
$$;

create function public.dicta_vocab_write_content(p_user uuid,p_card text,item jsonb,p_version integer,p_deleted timestamptz default null)
returns boolean language plpgsql set search_path='' as $$
declare changed integer;
begin
  if p_version is null then
    insert into public.dicta_cards(user_id,id,headword,meaning,example,kind,part_of_speech,source,lesson_id,topic,family,prepositions,deleted_at)
      values(p_user,p_card,item->>'word',item->>'note',item->>'context',item->>'kind',item->>'partOfSpeech',
        item->>'source',item->>'lessonId',item->>'topic',nullif(item->'family','null'),nullif(item->'prepositions','null'),p_deleted);
  else
    update public.dicta_cards set headword=item->>'word',meaning=item->>'note',example=item->>'context',kind=item->>'kind',
      part_of_speech=item->>'partOfSpeech',source=item->>'source',lesson_id=item->>'lessonId',topic=item->>'topic',
      family=nullif(item->'family','null'),prepositions=nullif(item->'prepositions','null'),updated_at=now(),version=version+1
      where user_id=p_user and id=p_card and version=p_version and deleted_at is null;
  end if;
  get diagnostics changed=row_count;
  return changed=1;
end $$;

create function public.dicta_vocab_write_schedule(p_user uuid,p_card text,item jsonb,p_version integer)
returns boolean language plpgsql set search_path='' as $$
declare changed integer;
begin
  if p_version is null then
    insert into public.dicta_card_schedule(user_id,card_id,level,legacy_stage,due,last_reviewed)
      values(p_user,p_card,(item->>'level')::smallint,(item->>'stage')::smallint,(item->>'due')::date,(item->>'lastReviewed')::date);
  else
    update public.dicta_card_schedule set level=(item->>'level')::smallint,due=(item->>'due')::date,
      last_reviewed=(item->>'lastReviewed')::date,updated_at=now(),version=version+1
      where user_id=p_user and card_id=p_card and version=p_version;
  end if;
  get diagnostics changed=row_count;
  return changed=1;
end $$;

create function public.dicta_vocab_migrate(p_user uuid) returns integer
language plpgsql set search_path='' as $$
declare
  legacy jsonb; item jsonb; expected jsonb; stored jsonb; content jsonb; timing jsonb;
  card text; deck uuid; num_cards integer; deleted timestamptz;
begin
  perform public.dicta_vocab_lock(p_user);
  select card_count into num_cards from public.dicta_vocab_migrations where user_id=p_user;
  if found then return num_cards; end if;
  insert into public.dicta_online_state(user_id,value) values(p_user,'{}') on conflict do nothing;
  select coalesce(value->'words','[]') into legacy from public.dicta_online_state where user_id=p_user for update;
  if jsonb_typeof(legacy) is distinct from 'array' then raise invalid_parameter_value using message='DICTA_LEGACY_WORDS_SHAPE'; end if;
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
    deck := public.dicta_vocab_deck(p_user,content->>'topic');
    insert into public.dicta_deck_cards(user_id,deck_id,card_id) values(p_user,deck,card);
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
    or (select count(*) from public.dicta_deck_cards where user_id=p_user)<>num_cards then
    raise check_violation using message='DICTA_MIGRATION_COUNT';
  end if;
  insert into public.dicta_vocab_migrations(user_id,card_count,checksum) values(p_user,num_cards,md5(legacy::text));
  return num_cards;
end $$;

-- Old tabs cannot mutate the backup after cutover, including during rollback.
create function public.dicta_vocab_freeze_legacy() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if (new.value->'words') is distinct from (old.value->'words') and
    exists(select 1 from public.dicta_vocab_migrations where user_id=new.user_id) then
    raise object_not_in_prerequisite_state using message='DICTA_RELOAD_VOCABULARY';
  end if;
  return new;
end $$;
create trigger dicta_vocab_freeze_legacy before update of value on public.dicta_online_state
for each row execute function public.dicta_vocab_freeze_legacy();

create function public.dicta_vocab_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner uuid := auth.uid(); enabled boolean; snapshot jsonb;
begin
  if owner is null then raise insufficient_privilege; end if;
  select active into enabled from public.dicta_vocab_migrations where user_id=owner;
  select value into snapshot from public.dicta_online_state where user_id=owner;
  snapshot := coalesce(snapshot,'{}');
  if enabled is null and not (snapshot ? 'words') then
    perform public.dicta_vocab_lock(owner);
    select active into enabled from public.dicta_vocab_migrations where user_id=owner;
    if enabled is null then
      insert into public.dicta_online_state(user_id,value) values(owner,'{}') on conflict do nothing;
      select value into snapshot from public.dicta_online_state where user_id=owner for update;
      if not (snapshot ? 'words') then
        perform public.dicta_vocab_migrate(owner);
        enabled := true;
      end if;
    end if;
  end if;
  return jsonb_build_object('mode',case enabled when true then 'rows' when false then 'rollback' else 'legacy' end,
    'state',case when enabled is true then snapshot-'words' else snapshot end);
end $$;

create function public.dicta_vocab_page(p_after text default null) returns setof jsonb
language sql stable security invoker set search_path='' as $$
  select public.dicta_vocab_card_content(c) || public.dicta_vocab_card_timing(s) ||
    jsonb_build_object('id',c.id,'contentVersion',c.version,'scheduleVersion',s.version,'createdAt',c.created_at)
  from public.dicta_cards c join public.dicta_card_schedule s on (s.user_id,s.card_id)=(c.user_id,c.id)
  where c.user_id=(select auth.uid()) and c.deleted_at is null and (p_after is null or c.id>p_after)
  order by c.id limit 500
$$;

create function public.dicta_vocab_apply(p_ops jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner uuid := auth.uid(); op jsonb; op_id uuid; card text; op_kind text; base_version integer; deck uuid;
  payload jsonb; response jsonb := '[]'; receipt jsonb; result text; row_version integer;
  card_count integer;
begin
  if owner is null then raise insufficient_privilege; end if;
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops) not between 1 and 25 then
    raise invalid_parameter_value using message='DICTA_VOCAB_BATCH';
  end if;
  if octet_length(p_ops::text)>900000 then raise invalid_parameter_value using message='DICTA_VOCAB_BATCH_BYTES'; end if;
  perform public.dicta_vocab_lock(owner);
  if not exists(select 1 from public.dicta_vocab_migrations where user_id=owner and active) then
    raise object_not_in_prerequisite_state using message='DICTA_VOCAB_NOT_ACTIVE';
  end if;
  for op in select value from jsonb_array_elements(p_ops) loop
    op_id := (op->>'id')::uuid;
    select r.result into receipt from public.dicta_vocab_receipts r where user_id=owner and operation_id=op_id;
    if found then response := response || jsonb_build_array(receipt); continue; end if;
    card := op->>'cardId'; op_kind := op->>'kind'; payload := op->'value'; row_version := null;
    result := 'conflict';
    begin
      base_version := (op->>'version')::integer;
      if not coalesce(public.dicta_vocab_text(op,'cardId',150,true),false) then raise invalid_parameter_value; end if;
      case
        when op ? 'dependsOn' and not exists(select 1 from public.dicta_vocab_receipts r
          where r.user_id=owner and r.operation_id=(op->>'dependsOn')::uuid and r.result->>'status'='saved') then
          result := 'conflict';
        when op_kind in ('create','import') then
          select version into row_version from public.dicta_cards where user_id=owner and id=card;
          if row_version is not null then
            if op_kind='import' then result := 'existing'; end if;
          else
            if card_count is null then card_count := (select count(*) from public.dicta_cards where user_id=owner); end if;
            if card_count >= (select cards from public.dicta_vocab_limits()) then
              raise check_violation using message='DICTA_CARD_LIMIT';
            end if;
            perform public.dicta_vocab_write_content(owner,card,public.dicta_vocab_prepare(payload),null);
            perform public.dicta_vocab_write_schedule(owner,card,public.dicta_vocab_schedule(payload),null);
            deck := public.dicta_vocab_deck(owner,payload->>'topic');
            insert into public.dicta_deck_cards(user_id,deck_id,card_id) values(owner,deck,card);
            result := 'saved'; row_version := 1; card_count := card_count+1;
          end if;
        when op_kind='content' and base_version>0 then
          if public.dicta_vocab_write_content(owner,card,public.dicta_vocab_prepare(payload),base_version) then
            result := 'saved'; row_version := base_version+1;
          end if;
        when op_kind='schedule' and base_version>0 then
          if exists(select 1 from public.dicta_cards where user_id=owner and id=card and deleted_at is null)
            and public.dicta_vocab_write_schedule(owner,card,public.dicta_vocab_schedule(payload),base_version) then
            result := 'saved'; row_version := base_version+1;
          end if;
        when op_kind in ('delete','restore') and base_version>0 then
          update public.dicta_cards set deleted_at=case when op_kind='delete' then now() end,version=version+1,updated_at=now()
            where user_id=owner and id=card and version=base_version and (deleted_at is null)=(op_kind='delete')
            returning version into row_version;
          if found then result := 'saved'; end if;
        when op_kind in ('link','unlink') then
          deck := (op->>'deckId')::uuid;
          if exists(select 1 from public.dicta_cards where user_id=owner and id=card and deleted_at is null)
            and exists(select 1 from public.dicta_decks where user_id=owner and id=deck and deleted_at is null) then
            if op_kind='link' then
              insert into public.dicta_deck_cards(user_id,deck_id,card_id) values(owner,deck,card) on conflict do nothing;
            else
              delete from public.dicta_deck_cards where user_id=owner and deck_id=deck and card_id=card;
              if not exists(select 1 from public.dicta_deck_cards where user_id=owner and card_id=card) then
                insert into public.dicta_deck_cards(user_id,deck_id,card_id)
                  values(owner,public.dicta_vocab_deck(owner,null),card);
              end if;
            end if;
            result := 'saved';
          end if;
        else result := 'invalid';
      end case;
    exception
      when unique_violation then result := 'duplicate';
      when check_violation then
        result := case sqlerrm when 'DICTA_CARD_LIMIT' then 'limit' when 'DICTA_DECK_LIMIT' then 'deck_limit' else 'invalid' end;
      when data_exception or not_null_violation then result := 'invalid';
    end;
    receipt := jsonb_build_object('id',op_id,'status',result,'version',row_version);
    insert into public.dicta_vocab_receipts(user_id,operation_id,result) values(owner,op_id,receipt);
    response := response || jsonb_build_array(receipt);
  end loop;
  return response;
end $$;

-- Lock the same account as the sync RPC. Limit each background invocation.
create function public.dicta_vocab_purge() returns integer
language plpgsql set search_path='' as $$
declare candidate uuid; count_for_owner integer; total integer := 0;
begin
  for candidate in
    select distinct c.user_id from public.dicta_cards c
    inner join public.dicta_vocab_migrations m on m.user_id=c.user_id and m.active
    where c.deleted_at < now()-interval '30 days' order by c.user_id limit 50
  loop
    perform public.dicta_vocab_lock(candidate);
    delete from public.dicta_cards c where c.user_id=candidate and c.deleted_at < now()-interval '30 days'
      and c.id in (select id from public.dicta_cards where user_id=candidate
        and deleted_at < now()-interval '30 days' order by deleted_at limit 500);
    get diagnostics count_for_owner=row_count;
    total := total+count_for_owner;
  end loop;
  return total;
end $$;

revoke all on function public.dicta_vocab_lock(uuid),public.dicta_vocab_limits(),public.dicta_vocab_deck(uuid,text),
  public.dicta_vocab_prepare(jsonb),public.dicta_vocab_schedule(jsonb),
  public.dicta_vocab_write_content(uuid,text,jsonb,integer,timestamptz),
  public.dicta_vocab_write_schedule(uuid,text,jsonb,integer),public.dicta_vocab_migrate(uuid),
  public.dicta_vocab_freeze_legacy(),public.dicta_vocab_purge(),
  public.dicta_vocab_state(),public.dicta_vocab_apply(jsonb),public.dicta_vocab_page(text)
  from public,anon,authenticated;
grant execute on function public.dicta_vocab_state(),public.dicta_vocab_apply(jsonb),public.dicta_vocab_page(text) to authenticated;

commit;
