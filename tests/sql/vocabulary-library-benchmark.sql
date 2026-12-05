-- Run via tests/run-vocabulary-sql.ps1 -Benchmark in the disposable local instance.
begin;
select pg_database_size(current_database()) as database_before,
       pg_total_relation_size('public.dicta_vocab_receipts') as receipts_before
\gset
insert into auth.users(id) values ('11160000-0000-4000-8000-000000000001');
select public.dicta_vocab_migrate('11160000-0000-4000-8000-000000000001');
insert into public.dicta_decks(user_id,id,name,kind,sort_order)
select '11160000-0000-4000-8000-000000000001',md5('benchmark deck '||i)::uuid,'Deck '||i,'user',i
from generate_series(0,9) i;
insert into public.dicta_cards(user_id,id,headword,meaning)
select '11160000-0000-4000-8000-000000000001','bench-'||lpad(i::text,5,'0'),'Sample term '||i,'Nghĩa tiếng Việt '||i
from generate_series(1,15000) i;
insert into public.dicta_card_schedule(user_id,card_id,level,due)
select user_id,id,(right(id,5)::integer % 5)+1,current_date+((right(id,5)::integer % 50)-25)
from public.dicta_cards where user_id='11160000-0000-4000-8000-000000000001';
insert into public.dicta_deck_cards(user_id,deck_id,card_id)
select user_id,md5('benchmark deck '||(right(id,5)::integer % 10))::uuid,id
from public.dicta_cards where user_id='11160000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub','11160000-0000-4000-8000-000000000001',true);
\echo Import 5000 cards in 25 batches of 200
\timing on
do $$
declare batch_start integer; result jsonb;
begin
  for batch_start in 0..24 loop
    result := public.dicta_vocab_library_apply((
      select jsonb_agg(jsonb_build_object(
        'id',md5('benchmark import '||i)::uuid,'kind','import','cardId','bench-'||lpad(i::text,5,'0'),
        'deckIds',jsonb_build_array(md5('benchmark deck '||(i % 10))::uuid),
        'value',jsonb_build_object('word','Sample term '||i,'note','Nghĩa tiếng Việt '||i,'due',current_date+((i-15001)/20))
      ) order by i)
      from generate_series(15001+(batch_start*200),15200+(batch_start*200)) i
    ));
    if jsonb_array_length(result)<>200 or exists(select 1 from jsonb_array_elements(result) r where r->>'status'<>'saved') then
      raise exception 'Benchmark import batch % failed', batch_start;
    end if;
  end loop;
end $$;
\timing off
reset role;
select pg_total_relation_size('public.dicta_vocab_receipts') as receipts_after_import,
       count(*) as receipt_rows_after_import
from public.dicta_vocab_receipts
\gset

set local role authenticated;
\echo Review 1000 cards in 5 batches of 200
\timing on
do $$
declare batch_start integer; result jsonb;
begin
  for batch_start in 0..4 loop
    result := public.dicta_vocab_library_apply((
      select jsonb_agg(jsonb_build_object(
        'id',md5('benchmark schedule '||i)::uuid,'kind','schedule','cardId','bench-'||lpad(i::text,5,'0'),
        'version',1,'value',jsonb_build_object('level',2,'due',current_date+3,'lastReviewed',current_date)
      ) order by i)
      from generate_series(1+(batch_start*200),200+(batch_start*200)) i
    ));
    if jsonb_array_length(result)<>200 or exists(select 1 from jsonb_array_elements(result) r where r->>'status'<>'saved') then
      raise exception 'Benchmark review batch % failed', batch_start;
    end if;
  end loop;
end $$;
\timing off
reset role;

\echo Operation receipts, count and physical MB including indexes and TOAST
select stage, receipt_rows, round(bytes/1000000.0,4) as total_mb,
       round((bytes-lag(bytes) over (order by stage_no))/1000000.0,4) as increase_mb
from (values (0,'before',0::bigint,:receipts_before::bigint),
             (1,'after 5000 imports',:receipt_rows_after_import::bigint,:receipts_after_import::bigint),
             (2,'after 1000 reviews',(select count(*) from public.dicta_vocab_receipts),
                 pg_total_relation_size('public.dicta_vocab_receipts'))) as sizes(stage_no,stage,receipt_rows,bytes)
order by stage_no;

do $$
begin
  if (select count(*) from public.dicta_vocab_receipts) <> 6000 then
    raise exception 'Benchmark expected 6000 operation receipts';
  end if;
end $$;

analyze public.dicta_cards;
analyze public.dicta_card_schedule;
analyze public.dicta_deck_cards;
set local role authenticated;
\timing on
\echo Library context with 20000 cards and 11 decks
select result->>'cardCount' as cards,jsonb_array_length(result->'decks') as decks
from (select public.dicta_vocab_library_context() as result) q;
\echo First 50 cards in a 2000-card deck
select result->>'total' as matches,jsonb_array_length(result->'cards') as page_size
from (select public.dicta_vocab_library_page(p_deck=>md5('benchmark deck 4')::uuid) as result) q;
\echo Accent-insensitive substring search across 20000 cards
select result->>'total' as matches,jsonb_array_length(result->'cards') as page_size
from (select public.dicta_vocab_library_page(p_query=>'tieng viet 1762') as result) q;
\echo Build active due-card queue as an ordered ID array
select cardinality(array(
  select c.id from public.dicta_card_schedule s join public.dicta_cards c
  on (c.user_id,c.id)=(s.user_id,s.card_id)
  where s.user_id=(select auth.uid()) and (s.due is null or s.due<=current_date) and c.deleted_at is null
  order by c.id
)) as due_count;
\timing off
reset role;

\echo Physical size by table and index in decimal MB. Indexes are already included in each table total.
select n.nspname as schema, r.relname as relation, case when r.relkind='i' then 'index' else 'table' end as kind,
       indexed.relname as indexed_table, am.amname as access_method,
       pg_total_relation_size(r.oid) as bytes, round(pg_total_relation_size(r.oid)/1000000.0,4) as mb
from pg_class r
join pg_namespace n on n.oid=r.relnamespace
left join pg_index ix on ix.indexrelid=r.oid
left join pg_class indexed on indexed.oid=ix.indrelid
left join pg_am am on am.oid=r.relam
where r.relkind in ('r','i') and n.nspname in ('public','auth','storage')
order by n.nspname, coalesce(indexed.relname,r.relname), r.relkind desc, r.relname;

\echo Vocabulary footprint and total PostgreSQL database, decimal MB
select round(sum(pg_total_relation_size(r.oid))/1000000.0,4) as vocabulary_mb,
       round(100 * sum(pg_total_relation_size(r.oid))/500000000.0,3) as pct_of_500_mb,
       round(:database_before/1000000.0,4) as database_before_mb,
       round(pg_database_size(current_database())/1000000.0,4) as database_after_mb,
       round((pg_database_size(current_database())-:database_before)/1000000.0,4) as database_growth_mb
from pg_class r join pg_namespace n on n.oid=r.relnamespace
where n.nspname='public' and r.relkind='r'
  and (r.relname in ('dicta_cards','dicta_decks','dicta_deck_cards','dicta_card_schedule') or r.relname like 'dicta_vocab_%');
rollback;
