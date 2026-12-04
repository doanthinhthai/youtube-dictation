-- Read only. Run before the schema files, through the SQL Editor or psql.
select current_setting('server_version') as server_version,
  current_setting('server_version_num')::integer as server_version_num,
  current_setting('server_encoding') as server_encoding,
  current_setting('server_version_num')::integer >= 130000
    and current_setting('server_encoding')='UTF8'
    and to_regprocedure('pg_catalog.gen_random_uuid()') is not null
    and to_regprocedure('pg_catalog.hashtextextended(text,bigint)') is not null as vocabulary_compatible,
  to_regclass('public.dicta_online_state') is not null as base_schema_present,
  to_regclass('public.dicta_vocab_migrations') is not null as vocabulary_schema_present,
  to_regprocedure('public.dicta_vocab_export()') is not null as rollout_tools_present;
