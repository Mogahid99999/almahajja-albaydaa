-- Run once after restore.sh, as supabase_admin, in ONE psql session:
--   psql -U supabase_admin -c "set restore.fn_base = 'http://api-gw:8000/functions/v1'" \
--        -f post-restore.sql -f <dump>/cron_jobs.sql
--   fn_base = where the DB reaches the edge functions (inside the compose network).
-- Authorization values stay as they are: legacy HS256 JWTs, and our stack uses the same JWT secret.
\set ON_ERROR_STOP on
begin;

-- 1. the per-row push trigger function: swap the hosted functions URL
do $$
declare d text;
begin
  d := pg_get_functiondef('public.notify_push_on_notification()'::regprocedure);
  d := regexp_replace(d, 'https://[a-z0-9]+\.supabase\.co/functions/v1', current_setting('restore.fn_base'), 'g');
  execute d;
end $$;

-- 2. the paced push queue target (0131)
update public.push_config
   set url = regexp_replace(url, 'https://[a-z0-9]+\.supabase\.co/functions/v1', current_setting('restore.fn_base'));

-- 3. nothing else may still call the hosted project
do $$
declare n int;
begin
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.prosrc ilike '%.supabase.co%';
  if n > 0 then raise exception 'post-restore: % public functions still reference supabase.co', n; end if;
  if exists (select 1 from public.push_config where url ilike '%.supabase.co%') then
    raise exception 'post-restore: push_config still points at supabase.co';
  end if;
end $$;

commit;

-- 4. cron jobs (cron.job is not in the dump): \i the dump's cron_jobs.sql next
