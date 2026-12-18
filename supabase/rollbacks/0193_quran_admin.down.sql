-- Rollback of 0193_quran_admin.sql. Keeps the rows: the tables stay (closed to clients),
-- the new functions go, and the three it changed are put back as they were.
begin;
drop function if exists public.admin_quran_summary();
drop function if exists public.admin_quran_overview(jsonb);
drop function if exists public.admin_quran_students(jsonb);
drop function if exists public.admin_quran_records(jsonb);
drop function if exists public.admin_quran_usage(jsonb);
drop function if exists public.admin_quran_exams(jsonb);
drop function if exists public.admin_quran_social(jsonb);
drop function if exists public.admin_quran_reciters(jsonb);
drop function if exists public.admin_quran_reciter_set(jsonb);
drop function if exists public.admin_quran_content();
drop function if exists public.admin_quran_content_set(jsonb);
drop function if exists public.admin_quran_ops(jsonb);
drop function if exists public.admin_quran_student(uuid);
drop function if exists public.quran_touch(jsonb);
drop function if exists public.quran_kpi(integer, integer, text, integer);
drop function if exists public.quran_ev(integer, integer, text);
drop function if exists public.quran_act(integer, integer, text, integer);
drop function if exists public.quran_span(jsonb);
drop function if exists public.quran_kept(integer);
drop function if exists public.quran_pages(int4multirange);
drop function if exists public.quran_rows(jsonb);
drop function if exists public.quran_name(uuid);
drop function if exists public.quran_n(int4multirange);

create or replace function public.touch_mushaf_open()
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return;
  end if;
  insert into public.mushaf_usage as m (user_id)
  values (v_uid)
  on conflict (user_id) do update
     set last_opened_at = now()
   where (m.last_opened_at at time zone 'Asia/Riyadh')::date
         <> (now() at time zone 'Asia/Riyadh')::date;
end;
$$;
revoke all on function public.touch_mushaf_open() from public, anon;
grant execute on function public.touch_mushaf_open() to authenticated;

create or replace function public.hifz_open()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'enabled', f.on_,
    'social',  f.on_ and public.hifz_flag_for_caller('hifz_social_enabled'),
    'pair',    f.on_ and public.hifz_flag_for_caller('hifz_pair_enabled'))
    || coalesce((select jsonb_build_object('rev', u.rev) from public.hifz_users u where f.on_ and u.user_id = auth.uid()), '{}'::jsonb)
    from (select public.hifz_flag_for_caller('hifz_enabled') as on_) f;
$$;
revoke all on function public.hifz_open() from public, anon;
grant execute on function public.hifz_open() to authenticated, service_role;

create or replace function public.quran_pair_finish(p jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  x     public.quran_pairs;
  v_sec integer := greatest(0, least((p->>'sec')::int, (p->>'to')::int - (p->>'from')::int));
  v_day integer := (to_timestamp((p->>'from')::bigint) at time zone 'Asia/Riyadh')::date - date '1970-01-01';
begin
  update public.quran_pairs q set st = 'done', sec = v_sec, day = v_day
    from public.quran_companions c
   where q.id = (p->>'id')::uuid and q.due is null and q.st <> 'done' and c.id = q.companion
     and q.by_user = (p->>'a')::uuid and (p->>'b')::uuid in (c.a, c.b) and (p->>'b')::uuid <> q.by_user
  returning q.* into x;
  if x.id is null then return false; end if;
  if v_sec >= 60 then
    insert into public.quran_companion_items (id, companion, kind, body, ref, day) values (gen_random_uuid(), x.companion, 'pair', round(v_sec / 60.0)::int::text, x.id, v_day);
  end if;
  return true;
end;
$$;
revoke all on function public.quran_pair_finish(jsonb) from public, anon, authenticated;

drop index if exists public.hifz_events_day;
-- Left on purpose (data): quran_days, quran_audio_days, quran_touch_last, quran_content, quran_reciters,
-- quran_admin_log, quran_suras, quran_juz, quran_pairs.why, app_config 'quran_default_reciter'.
commit;
