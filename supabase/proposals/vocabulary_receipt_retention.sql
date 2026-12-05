-- DRAFT. Keep out of the migration sequence until the offline replay window is enforced.
-- Give all old receipts a full retention window starting at migration time.
begin;

alter table public.dicta_vocab_receipts
  add column created_at timestamptz not null default now();

create index dicta_vocab_receipts_created_idx
  on public.dicta_vocab_receipts (created_at, user_id, operation_id);

create function public.dicta_vocab_prune_receipts(p_batch integer default 1000)
returns integer
language sql volatile security invoker
set search_path = pg_catalog
as $$
  with expired as (
    select user_id, operation_id
    from public.dicta_vocab_receipts
    where created_at < now() - interval '90 days'
    order by created_at, user_id, operation_id
    limit greatest(1, least(coalesce(p_batch, 1000), 5000))
    for update skip locked
  ), removed as (
    delete from public.dicta_vocab_receipts r using expired e
    where (r.user_id, r.operation_id) = (e.user_id, e.operation_id)
    returning 1
  )
  select count(*)::integer from removed;
$$;

revoke all on function public.dicta_vocab_prune_receipts(integer) from public, anon, authenticated;
grant execute on function public.dicta_vocab_prune_receipts(integer) to service_role;

commit;
