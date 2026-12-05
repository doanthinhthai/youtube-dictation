-- Read-only object checks, before and after the ordered schema files.
with migration_markers(file, present) as (values
  ('online.sql', to_regclass('public.dicta_online_state') is not null
    and to_regclass('public.dicta_online_lessons') is not null
    and to_regclass('public.dicta_online_audio_reservations') is not null),
  ('auth.sql', to_regclass('public.dicta_online_usernames') is not null
    and to_regprocedure('public.dicta_claim_username(text)') is not null
    and to_regprocedure('public.dicta_login_email(text)') is not null),
  ('20261125_progress.sql', to_regclass('public.dicta_online_progress_receipts') is not null
    and to_regprocedure('public.dicta_online_apply_progress(jsonb)') is not null),
  ('20261125_private_lessons.sql', to_regprocedure('public.dicta_online_create_lesson(uuid,text,jsonb,bigint,text,bigint)') is not null
    and to_regprocedure('public.dicta_online_reconcile_uploads(uuid)') is not null),
  ('20261204_vocabulary.sql', to_regclass('public.dicta_card_schedule') is not null
    and to_regclass('public.dicta_vocab_migrations') is not null
    and to_regprocedure('public.dicta_vocab_state()') is not null
    and exists(select from pg_catalog.pg_trigger where tgrelid=to_regclass('public.dicta_online_state')
      and tgname='dicta_vocab_freeze_legacy' and tgenabled in ('O','A') and not tgisinternal)),
  ('20261204_vocabulary_rollout.sql', to_regclass('public.dicta_vocab_merge_plans') is not null
    and to_regprocedure('public.dicta_vocab_export()') is not null
    and to_regprocedure('public.dicta_vocab_rollout_report(uuid,jsonb)') is not null),
  ('20261204_vocabulary_library.sql', to_regclass('public.dicta_vocab_removed_memberships') is not null
    and to_regclass('public.dicta_cards_library_search') is not null
    and to_regprocedure('public.dicta_vocab_library_apply(jsonb)') is not null),
  ('20261204_vocabulary_review.sql', to_regprocedure('public.dicta_vocab_review_page(uuid,text,text,text,text,text,integer,date)') is not null),
  ('20261204_vocabulary_review_snapshot.sql', to_regprocedure('public.dicta_vocab_review_snapshot(uuid,text,text,text,date)') is not null
    and to_regprocedure('public.dicta_vocab_review_cards(jsonb)') is not null),
  ('20261204_vocabulary_content_patch.sql', to_regprocedure('public.dicta_vocab_library_apply_patch(jsonb)') is not null),
  ('20261204_vocabulary_letter_review.sql', to_regprocedure('public.dicta_vocab_letter_review_snapshot(uuid,text,text,text,date)') is not null)
)
select current_setting('server_version') as server_version,
  current_setting('server_version_num')::integer as server_version_num,
  current_setting('server_encoding') as server_encoding,
  current_setting('server_version_num')::integer >= 130000
    and current_setting('server_encoding')='UTF8'
    and to_regprocedure('pg_catalog.gen_random_uuid()') is not null
    and to_regprocedure('pg_catalog.hashtextextended(text,bigint)') is not null as vocabulary_compatible,
  to_regclass('public.dicta_online_state') is not null as base_schema_present,
  to_regclass('public.dicta_vocab_migrations') is not null as vocabulary_schema_present,
  to_regprocedure('public.dicta_vocab_export()') is not null as rollout_tools_present,
  jsonb_object_agg(file,present) as migration_checks,
  bool_and(present) as all_migrations_present
from migration_markers;
