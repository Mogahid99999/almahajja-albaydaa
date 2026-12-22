-- =============================================================================
-- 0187_hifz_flags.sql
-- المَحجّة البَيْضَاء — منظومة الحفظ, phase م0: the three rollout flags (TRD 3.3).
--
--   app_config hifz_enabled / hifz_social_enabled / hifz_pair_enabled
--     'off' | 'staff' | 'all'; a missing row or any other value = 'off'.
--   The second and third also need the first. Same staff rule as live_enabled.
--
-- app_open() answers them in a new key, `hifz`; released apps ignore it. Its
-- body is the live production one (read 2026-12-17) plus that key. Later
-- phases extend hifz_open(), not app_open().
--
-- Seeded 'off'. Append-only, idempotent.
-- Rollback: supabase/rollbacks/0187_hifz_flags.down.sql
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

insert into public.app_config (key, value) values
  ('hifz_enabled', 'off'), ('hifz_social_enabled', 'off'), ('hifz_pair_enabled', 'off')
on conflict (key) do nothing;

create or replace function public.hifz_flag_for_caller(p_key text)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case (select lower(btrim(c.value)) from public.app_config c
                         where c.key = p_key
                           and p_key in ('hifz_enabled', 'hifz_social_enabled', 'hifz_pair_enabled'))
           when 'all'   then auth.uid() is not null
           when 'staff' then public.is_content_manager() or public.is_sheikh()
         end, false);
$$;
revoke all on function public.hifz_flag_for_caller(text) from public, anon;
grant execute on function public.hifz_flag_for_caller(text) to authenticated, service_role;

create or replace function public.hifz_open()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'enabled', f.on_,
    'social',  f.on_ and public.hifz_flag_for_caller('hifz_social_enabled'),
    'pair',    f.on_ and public.hifz_flag_for_caller('hifz_pair_enabled'))
    from (select public.hifz_flag_for_caller('hifz_enabled') as on_) f;
$$;
revoke all on function public.hifz_open() from public, anon;
grant execute on function public.hifz_open() to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.app_open()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_banned timestamptz;
  v_exists boolean;
  v_goals  bigint := 0;
begin
  if v_uid is null then
    return jsonb_build_object('user_exists', false);
  end if;

  select true, u.banned_until into v_exists, v_banned from auth.users u where u.id = v_uid;
  if not coalesce(v_exists, false) then
    return jsonb_build_object('user_exists', false);
  end if;

  update public.profiles
     set last_opened_at = now()
   where id = v_uid
     and (last_opened_at is null
          or last_opened_at < now() - interval '1 hour'
          or (last_opened_at + interval '3 hours')::date <> (now() + interval '3 hours')::date);

  if to_regclass('public.buddy_goals') is not null then
    execute 'select count(*) from public.buddy_goals where b_user_id = $1 and status = ''pending'''
      into v_goals using v_uid;
  end if;

  return jsonb_build_object(
    'user_exists', true,
    'banned', coalesce(v_banned > now(), false),
    'unread', (select count(*) from public.notifications n
                where n.user_id = v_uid and n.read_at is null),
    'latest_notification_at', (select max(n.created_at) from public.notifications n
                                where n.user_id = v_uid),
    'buddy', jsonb_build_object(
      'incoming', (select count(*) from public.buddy_requests r
                    where r.to_user_id = v_uid and r.status = 'pending'),
      'outgoing', (select count(*) from public.buddy_requests r
                    where r.from_user_id = v_uid and r.status = 'pending'),
      'goal_invites', v_goals),
    'daily_reminder', coalesce((select p.enabled from public.notification_prefs p
                                 where p.user_id = v_uid and p.type = 'daily_reminder'), false),
    'has_resumable', exists (select 1 from public.user_lecture_progress lp
                              where lp.user_id = v_uid and lp.completed = false and lp.position_sec > 0),
    'live', public.get_live_now(),
    'version', (select jsonb_object_agg(c.key, c.value) from public.app_config c
                 where c.key in ('min_app_version', 'app_download_url',
                                 'latest_app_version', 'latest_released_at')),
    -- 0158: «الجدول الأسبوعي» — the app refetches get_schedule only when this changes.
    'schedule_version', (select c.value from public.app_config c where c.key = 'schedule_version'),
    -- 0178: the caller's own profile, so admin edits reach the app's cached user.
    'profile', (select jsonb_build_object(
                  'display_name', p.display_name,
                  'gender', p.gender,
                  'role', p.role,
                  'email', u.email,
                  'phone', u.phone)
                  from auth.users u
                  left join public.profiles p on p.id = u.id
                 where u.id = v_uid),
    -- 0187: which parts of the memorization module this caller may see.
    'hifz', public.hifz_open()
  );
end;
$function$;
revoke all on function public.app_open() from public, anon;
grant execute on function public.app_open() to authenticated;
