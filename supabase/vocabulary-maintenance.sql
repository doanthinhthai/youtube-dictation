-- Optional production operation after the Phase 1 rollout is approved.
-- Enable the pg_cron extension in the Supabase dashboard first.
select cron.schedule('dicta-vocab-purge', '17 3 * * *', 'select public.dicta_vocab_purge()');
