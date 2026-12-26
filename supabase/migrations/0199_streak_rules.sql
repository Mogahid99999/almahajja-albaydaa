-- =============================================================================
-- 0199_streak_rules.sql
-- المداومة, the owner's rules of 2026-12-26:
--   · it breaks after 7 full days of absence: last day D, alive through D+7, broken from D+8;
--   · for the 7 days after that (D+8 … D+14) coming back with ANY activity brings it back, at most
--     once in 30 days. The days between are excused (restored, 0198): they join, never count;
--   · a day also counts by attending a live to its measure, by recorded memorization or review,
--     and by a mushaf page really read (not by opening the mushaf).
-- The two numbers live in streak_gap() and streak_window(), nowhere else.
--
-- streak_day_backfill: the days this migration added for past lives and Quran work, so the
-- rollback removes exactly them. Business record, one small row a day, no growth.
-- Append-only, idempotent. Rollback: supabase/rollbacks/0199_streak_rules.down.sql.
-- =============================================================================
create or replace function public.streak_gap() returns integer
language sql immutable parallel safe set search_path = public as $$ select 7 $$;
create or replace function public.streak_window() returns integer
language sql immutable parallel safe set search_path = public as $$ select 7 $$;
revoke all on function public.streak_gap(), public.streak_window() from public, anon;
grant execute on function public.streak_gap(), public.streak_window() to authenticated, service_role;

-- ── Reading the streak ──────────────────────────────────────────────────────
create or replace function public.streak_for_user(p_user_id uuid, p_today date default current_date)
returns integer language sql stable set search_path = public as $$
  with today as (
    select public.clamp_client_day(p_today) as t
  ),
  active as (
    select day as d, (not restored or seconds_listened >= 120) as real from public.daily_listening
     where user_id = p_user_id and meaningful
  ),
  gaps as (
    select d, real,
           case when d - lag(d) over (order by d) > public.streak_gap() then 1 else 0 end as brk
      from active
  ),
  grp as (
    select d, real, sum(brk) over (order by d) as island from gaps
  ),
  runs as (
    select count(*) filter (where real) as len, max(d) as last_day from grp group by island
  )
  select coalesce(
    (select len::int from runs, today
      where last_day >= today.t - public.streak_gap()
      order by last_day desc
      limit 1),
    0
  );
$$;

create or replace function public.get_journey_summary(p_today date default current_date)
returns table(completed_lectures bigint, total_seconds bigint, current_streak integer, longest_streak integer, active_days integer, week_metric goal_metric, week_target integer, week_current integer)
language sql stable set search_path = public as $$
  with active as (
    select day as d, (not restored or seconds_listened >= 120) as real from public.daily_listening
     where user_id = auth.uid() and meaningful
  ),
  gaps as (
    select d, real,
           case when d - lag(d) over (order by d) > public.streak_gap() then 1 else 0 end as brk
      from active
  ),
  grp as (
    select d, real, sum(brk) over (order by d) as island from gaps
  ),
  runs as (
    select count(*) filter (where real) as len from grp group by island
  ),
  wk as (select * from public.get_week_progress(p_today))
  select
    (select count(*) from public.user_lecture_progress p
       where p.user_id = auth.uid() and p.completed)::bigint,
    (select coalesce(sum(seconds_listened), 0) from public.daily_listening
       where user_id = auth.uid())::bigint,
    public.get_current_streak(p_today),
    (select coalesce(max(len), 0)::int from runs),
    (select count(*) filter (where real)::int from active),
    (select metric  from wk),
    (select target  from wk),
    (select current from wk);
$$;

create or replace function public.get_streak_status(p_today date default current_date)
returns table(current_streak integer, today_counted boolean, recovery_available boolean, recovery_days_left integer)
language sql stable set search_path = public as $$
  with today as (
    select public.clamp_client_day(p_today) as t
  ),
  last_prev as (
    select max(day) as d from public.daily_listening, today
     where user_id = auth.uid() and meaningful and day < today.t
  ),
  cool as (
    select coalesce(
      (select recovered_at is null or recovered_at < now() - interval '30 days'
         from public.streak_recovery_state where user_id = auth.uid()),
      true
    ) as ok
  ),
  win as (
    select coalesce(today.t - lp.d between public.streak_gap() + 1 and public.streak_gap() + public.streak_window(), false)
             and c.ok as available,
           (lp.d + public.streak_gap() + public.streak_window()) - today.t + 1 as days_left
      from last_prev lp, cool c, today
  )
  select
    public.get_current_streak(today.t),
    exists (select 1 from public.daily_listening
             where user_id = auth.uid() and day = today.t and meaningful),
    w.available,
    case when w.available then w.days_left else 0 end
  from win w, today;
$$;

-- ── Coming back ─────────────────────────────────────────────────────────────
-- Any activity on p_day: a run that ended 8 to 14 days before it is joined to it.
create or replace function public.streak_return(p_user uuid, p_day date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_last date;
  v_len  integer;
begin
  if p_user is null or p_day is null or p_day < current_date - public.streak_window() or p_day > current_date + 1 then return; end if;
  select max(day) into v_last from public.daily_listening where user_id = p_user and meaningful and day < p_day;
  if v_last is null or p_day - v_last not between public.streak_gap() + 1 and public.streak_gap() + public.streak_window() then return; end if;
  if exists (select 1 from public.streak_recovery_state where user_id = p_user and recovered_at >= now() - interval '30 days') then return; end if;

  select count(*) filter (where not restored or seconds_listened >= 120) into v_len from (
    select g.*, sum(brk) over (order by day desc) as back from (
      select day, restored, seconds_listened,
             case when lead(day) over (order by day) - day > public.streak_gap() then 1 else 0 end as brk
        from public.daily_listening where user_id = p_user and meaningful and day <= v_last) g) r
   where back = 0;

  insert into public.daily_listening as dl (user_id, day, seconds_listened, meaningful, restored)
  select p_user, d::date, 0, true, true from generate_series(v_last + 1, p_day - 1, interval '1 day') d
  on conflict (user_id, day) do update set meaningful = true, restored = true where not dl.meaningful;

  insert into public.streak_recovery_state (user_id, broke_at, streak_before, recovered_at)
  values (p_user, v_last + public.streak_gap() + 1, v_len, now())
  on conflict (user_id) do update
    set broke_at = excluded.broke_at, streak_before = excluded.streak_before, recovered_at = excluded.recovered_at;
end;
$$;

-- The day counts, whatever was in it. A day that was only excused becomes a real one.
create or replace function public.streak_day(p_user uuid, p_day date)
returns void language sql security definer set search_path = public as $$
  insert into public.daily_listening as dl (user_id, day, seconds_listened, meaningful)
  select p_user, p_day, 0, true
   where p_user is not null and p_day between current_date - 30 and current_date + 1
  on conflict (user_id, day) do update set meaningful = true, restored = false
   where not dl.meaningful or dl.restored;
$$;

-- One function behind every table a student's activity lands in. It never stops the student's own
-- write: a failure here is a warning. The listening tick (an update every 5 s) does not reach it:
-- the trigger fires on the first row of the day and when the day comes to count.
create or replace function public.streak_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Riyadh')::date;  -- where the row does not say the student's own day
  v_user  uuid;
  v_day   date;
  v_bits  integer;
begin
  case tg_table_name
    when 'daily_listening' then
      if tg_op = 'UPDATE' and not new.meaningful then return null; end if;  -- a day taken back is no activity
      perform public.streak_return(new.user_id, new.day);
    when 'live_attendance' then
      select (started_at at time zone 'Asia/Riyadh')::date into v_day from public.live_sessions where id = new.session_id;
      if new.qualified then perform public.streak_day(new.user_id, v_day); end if;
      perform public.streak_return(new.user_id, v_day);
    when 'hifz_events' then
      select user_id into v_user from public.hifz_users where u = new.u;
      v_day := date '1970-01-01' + new.day;
      -- 5 is «memorized before», noted while setting up: an activity, not a day of memorization.
      if new.kind <> 5 then perform public.streak_day(v_user, v_day); end if;
      perform public.streak_return(v_user, v_day);
    when 'hifz_docs' then
      -- «read»: a month of one phone, a bit for each day a page was really read (src/hifz/model/journey.ts).
      select user_id into v_user from public.hifz_users where u = new.u;
      v_bits := (new.body #>> '{}')::numeric::int;
      if tg_op = 'UPDATE' and jsonb_typeof(old.body) = 'number' then v_bits := v_bits & ~((old.body #>> '{}')::numeric::int); end if;
      for i in 0..30 loop
        if v_bits & (1 << i) <> 0 then perform public.streak_day(v_user, to_date(left(new.key, 7) || '-01', 'YYYY-MM-DD') + i); end if;
      end loop;
    when 'quran_days' then
      v_day := date '1970-01-01' + new.day;
      -- 8 saved a session · 16 an exam · 64 a live recitation · 128 a page really read
      if new.f & 216 <> 0 then perform public.streak_day(new.user_id, v_day); end if;
      perform public.streak_return(new.user_id, v_day);
    when 'questions' then
      perform public.streak_return(new.asker_id, v_today);
    else
      perform public.streak_return(new.user_id, v_today);
  end case;
  return null;
exception when others then
  raise warning 'streak_activity (%): %', tg_table_name, sqlerrm;
  return null;
end;
$$;
revoke all on function public.streak_return(uuid, date), public.streak_day(uuid, date), public.streak_activity() from public, anon, authenticated;

-- ── Listening: the recovery moved to the trigger, the rest is 0046/0090 as it was ───────
create or replace function public.apply_meaningful_activity(p_lecture_id uuid, p_seconds integer, p_completed boolean, p_day date)
returns void language plpgsql set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_seconds    integer;
  v_meaningful boolean;
  v_restored   boolean;
begin
  insert into public.daily_listening (user_id, day, seconds_listened, lecture_ids)
  values (
    v_uid,
    p_day,
    greatest(coalesce(p_seconds, 0), 0),
    case when p_lecture_id is null then '{}'::uuid[] else array[p_lecture_id] end
  )
  on conflict (user_id, day) do update set
    seconds_listened = public.daily_listening.seconds_listened
                       + greatest(coalesce(excluded.seconds_listened, 0), 0),
    lecture_ids = case
      when excluded.lecture_ids = '{}'::uuid[] then public.daily_listening.lecture_ids
      when public.daily_listening.lecture_ids @> excluded.lecture_ids
        then public.daily_listening.lecture_ids
      else public.daily_listening.lecture_ids || excluded.lecture_ids
    end
  returning seconds_listened, meaningful, restored into v_seconds, v_meaningful, v_restored;

  -- The day counts from 120 s listened or a completed lesson, also a day that was only excused.
  if (not v_meaningful or v_restored) and (coalesce(p_completed, false) or v_seconds >= 120) then
    update public.daily_listening set meaningful = true, restored = false
     where user_id = v_uid and day = p_day;
  end if;
end;
$$;

create or replace function public.record_quran_wird_day(p_day date default current_date)
returns void language plpgsql set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_day date := coalesce(p_day, current_date);
begin
  if v_uid is null then
    return;
  end if;
  if v_day > current_date + 1 or v_day < current_date - 30 then
    return;
  end if;

  insert into public.daily_listening (user_id, day, seconds_listened, lecture_ids, meaningful)
  values (v_uid, v_day, 0, '{}'::uuid[], true)
  on conflict (user_id, day) do update set meaningful = true, restored = false
   where not public.daily_listening.meaningful or public.daily_listening.restored;
end;
$$;

-- 0193, with one more bit let in: 128, a mushaf page really read.
create or replace function public.quran_touch(p jsonb)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_today integer := (now() at time zone 'Asia/Riyadh')::date - date '1970-01-01';
  v_pf    integer := case p->>'pf' when 'a' then 4096 when 'i' then 8192 when 'w' then 16384 else 0 end;
  v_id    uuid;
  r       jsonb;
begin
  if v_me is null or jsonb_typeof(p) <> 'object' then return; end if;
  if jsonb_array_length(coalesce(p->'d', '[]')) > 20 or jsonb_array_length(coalesce(p->'a', '[]')) > 60 then
    raise exception 'quran_touch: too much';
  end if;
  v_id := nullif(p->>'id', '')::uuid;
  if v_id is not null then
    if exists (select 1 from public.quran_touch_last t where t.user_id = v_me and t.id = v_id) then return; end if;
    insert into public.quran_touch_last as t (user_id, id) values (v_me, v_id)
      on conflict (user_id) do update set id = excluded.id;
  end if;
  for r in select * from jsonb_array_elements(coalesce(p->'d', '[]')) loop
    continue when (r->>0)::int not between v_today - 14 and v_today + 1;
    insert into public.quran_days as d (user_id, day, f, s_ok, s_fail, s_ms)
    values (v_me, (r->>0)::int, (((r->>1)::int & 255) | v_pf)::smallint,
            least(greatest(coalesce((r->>2)::int, 0), 0), 1000), least(greatest(coalesce((r->>3)::int, 0), 0), 1000),
            least(greatest(coalesce((r->>4)::int, 0), 0), 10000000))
    on conflict (user_id, day) do update
      set f = d.f | excluded.f,
          s_ok = least(d.s_ok + excluded.s_ok, 32000), s_fail = least(d.s_fail + excluded.s_fail, 32000),
          s_ms = least(d.s_ms::bigint + excluded.s_ms, 2000000000)::int;
    if (r->>1)::int & 1 <> 0 then
      insert into public.mushaf_usage as m (user_id) values (v_me)
      on conflict (user_id) do update set last_opened_at = now()
       where (m.last_opened_at at time zone 'Asia/Riyadh')::date <> (now() at time zone 'Asia/Riyadh')::date;
    end if;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p->'a', '[]')) loop
    continue when (r->>0)::int not between v_today - 14 and v_today + 1 or coalesce(r->>1, '') !~ '^[a-z0-9-]{2,32}$';
    insert into public.quran_audio_days as x (day, reciter, user_id, sec, dl, kb, err)
    values ((r->>0)::int, r->>1, v_me, least(greatest(coalesce((r->>2)::int, 0), 0), 86400), least(greatest(coalesce((r->>3)::int, 0), 0), 10000),
            least(greatest(coalesce((r->>4)::int, 0), 0), 10000000), least(greatest(coalesce((r->>5)::int, 0), 0), 10000))
    on conflict (day, reciter, user_id) do update
      set sec = least(x.sec + excluded.sec, 86400), dl = x.dl + excluded.dl, kb = least(x.kb::bigint + excluded.kb, 2000000000)::int, err = x.err + excluded.err;
  end loop;
end;
$$;

-- ── Reminders: the day after and the next, the last two before it breaks, and three times while
--    it can come back (its first day, the middle, its last). Quiet hours and once a day as before.
create or replace function public.dispatch_streak_reminders()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_local_hour     integer := extract(hour from now() + interval '3 hours')::int;
  v_local_midnight timestamptz := date_trunc('day', now() + interval '3 hours') - interval '3 hours';
  c_gap  constant integer := public.streak_gap();
  c_win  constant integer := public.streak_window();
  v_calm text[] := array[
    'حافظ على مداومتك، ولو بدرسٍ قصير',
    'مداومتك أمانة، أكمل اليوم ولو قليلاً، ولك الأجر'
  ];
  v_last_call text[] := array[
    'أنجز ولو اليسير اليوم حتى لا تفقد مداومتك',
    'بقيت خطوةٌ صغيرة لتُبقي مداومتك اليوم',
    'لا تدع مداومتك تنقطع، يسيرٌ يكفي'
  ];
  r       record;
  v_title text;
begin
  if v_local_hour >= 23 or v_local_hour < 5 then
    return;  -- quiet hours — never nudge at night
  end if;

  for r in
    select p.id as user_id, current_date - l.last_day as gap
      from (select user_id, max(day) as last_day from public.daily_listening
             where meaningful and day between current_date - (c_gap + c_win) and current_date
             group by user_id) l
      join public.profiles p on p.id = l.user_id
      left join public.notification_prefs np
        on np.user_id = p.id and np.type = 'streak_reminder'
     where p.role = 'student'
       and coalesce(np.enabled, true)
       and current_date - l.last_day in (1, 2, c_gap - 1, c_gap, c_gap + 1, c_gap + (c_win + 1) / 2, c_gap + c_win)
       and not exists (  -- once per user per (local) day
         select 1 from public.push_outbox n
          where n.user_id = p.id
            and n.type = 'streak_reminder'
            and n.created_at >= v_local_midnight
       )
  loop
    if r.gap <= c_gap then
      if public.streak_for_user(r.user_id) < 1 then continue; end if;
      v_title := case when r.gap <= 2 then v_calm[1 + floor(random() * array_length(v_calm, 1))::int]
                      else v_last_call[1 + floor(random() * array_length(v_last_call, 1))::int] end;
    else
      if exists (select 1 from public.streak_recovery_state
                  where user_id = r.user_id and recovered_at >= now() - interval '30 days') then continue; end if;
      v_title := 'يمكنك استعادة مداومتك اليوم بأي نشاط في التطبيق';
    end if;

    insert into public.push_outbox (user_id, type, title, body, data)
    values (
      r.user_id, 'streak_reminder', v_title, '',
      jsonb_build_object('route', '/(student)')
    );
  end loop;
end;
$$;

-- ── The admin's page (0198) by the same numbers ─────────────────────────────
create or replace function public.admin_user_streak(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  return (
    with active as (
      select day d, (not restored or seconds_listened >= 120) as real from public.daily_listening
       where user_id = p_user and meaningful
    ),
    grp as (
      select d, real, sum(brk) over (order by d) as island
        from (select d, real, case when d - lag(d) over (order by d) > public.streak_gap() then 1 else 0 end as brk from active) g
    ),
    runs as (
      select min(d) as first_day, max(d) as last_day, count(*) filter (where real) as days from grp group by island
    ),
    broken as (
      select r.*, (select sum(n.days) from runs n where n.last_day >= r.last_day) as after
        from runs r
       where r.last_day < current_date - public.streak_gap() and r.last_day >= current_date - 90 and r.days > 0
       order by r.last_day desc limit 5
    )
    select jsonb_build_object(
      'current', public.streak_for_user(p_user),
      'broken', coalesce((select jsonb_agg(jsonb_build_object(
          'first_day', first_day, 'last_day', last_day, 'days', days, 'after', after) order by last_day desc) from broken), '[]'::jsonb),
      'restores', coalesce((select jsonb_agg(x.j) from (
          select jsonb_build_object('id', s.id, 'at', s.created_at, 'before', s.before_days, 'after', s.after_days,
                   'by', p.display_name, 'undone', s.undone_at is not null) as j
            from public.streak_restores s left join public.profiles p on p.id = s.admin_id
           where s.user_id = p_user order by s.id desc limit 5) x), '[]'::jsonb))
  );
end;
$$;

create or replace function public.admin_restore_streak(p_user uuid, p_last_day date)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_before integer;
  v_after  integer;
  v_days   date[];
begin
  if not public.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('streak:' || p_user::text, 0));

  -- Only the end of a run that is really broken, as the page listed it.
  if p_last_day is null or p_last_day >= current_date - public.streak_gap() or p_last_day < current_date - 90
     or not exists (select 1 from public.daily_listening where user_id = p_user and day = p_last_day and meaningful)
     or exists (select 1 from public.daily_listening where user_id = p_user and meaningful
                 and day between p_last_day + 1 and p_last_day + public.streak_gap()) then
    raise exception 'تغيّرت مداومة الطالب، حدّث الصفحة' using errcode = '22023';
  end if;

  v_before := public.streak_for_user(p_user);
  with made as (
    insert into public.daily_listening as dl (user_id, day, seconds_listened, meaningful, restored)
    select p_user, d::date, 0, true, true
      from generate_series(p_last_day + 1, current_date - 1, interval '1 day') d
    on conflict (user_id, day) do update set meaningful = true, restored = true
      where not dl.meaningful
    returning dl.day
  )
  select array_agg(day order by day) into v_days from made;
  v_after := public.streak_for_user(p_user);

  insert into public.streak_restores (user_id, admin_id, last_day, days, before_days, after_days)
  values (p_user, auth.uid(), p_last_day, v_days, v_before, v_after);
  return v_after;
end;
$$;

-- ── Days already done and never counted (before the triggers exist, so nothing else moves) ──────
create table if not exists public.streak_day_backfill (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  src     text not null,      -- live | hifz | read
  made    boolean not null,   -- the row was made here (false: a row too short to count was made to count)
  at      timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.streak_day_backfill enable row level security;  -- no policies: a record for the rollback
revoke all on public.streak_day_backfill from public, anon, authenticated;

with src as (
  select a.user_id, (s.started_at at time zone 'Asia/Riyadh')::date as day, 1 as o, 'live' as src
    from public.live_attendance a join public.live_sessions s on s.id = a.session_id
   where a.qualified and s.started_at is not null
  union all
  select hu.user_id, date '1970-01-01' + e.day, 2, 'hifz'
    from public.hifz_events e join public.hifz_users hu on hu.u = e.u
   where not e.deleted and e.kind in (1, 2, 3, 4, 7, 8)
  union all
  select q.user_id, date '1970-01-01' + q.day, 2, 'hifz' from public.quran_days q where q.f & 64 <> 0
  union all
  select hu.user_id, to_date(left(d.key, 7) || '-01', 'YYYY-MM-DD') + i, 3, 'read'
    from public.hifz_docs d join public.hifz_users hu on hu.u = d.u, generate_series(0, 30) i
   where d.kind = 'read' and jsonb_typeof(d.body) = 'number' and d.key ~ '^\d{4}-\d{2}-' and (d.body #>> '{}')::numeric::int & (1 << i) <> 0
),
one as (
  select distinct on (user_id, day) user_id, day, src from src where day <= current_date + 1 order by user_id, day, o
)
insert into public.streak_day_backfill (user_id, day, src, made)
select o.user_id, o.day, o.src, dl.user_id is null
  from one o left join public.daily_listening dl using (user_id, day)
 where dl.user_id is null or not dl.meaningful or dl.restored
on conflict do nothing;

insert into public.daily_listening as dl (user_id, day, seconds_listened, meaningful)
select user_id, day, 0, true from public.streak_day_backfill
on conflict (user_id, day) do update set meaningful = true, restored = false
 where not dl.meaningful or dl.restored;

-- ── The triggers ────────────────────────────────────────────────────────────
do $$
declare
  r record;
begin
  for r in select * from (values
    ('daily_listening',  'insert or update of meaningful', 'when (not new.restored)'),
    ('live_attendance',  'insert or update of qualified',  ''),
    ('quiz_attempts',    'insert or update of submitted_at', ''),
    ('lecture_benefits', 'insert', ''),
    ('lecture_notes',    'insert or update of body', ''),
    ('lecture_bookmarks','insert', ''),
    ('questions',        'insert', ''),
    ('hifz_events',      'insert', 'when (not new.deleted and new.kind <> 6)'),
    ('hifz_docs',        'insert or update of body', 'when (new.kind = ''read'' and jsonb_typeof(new.body) = ''number'')'),
    ('quran_days',       'insert or update of f', 'when (new.f & 252 <> 0)')
  ) v(t, ev, cond) loop
    execute format('drop trigger if exists streak_activity on public.%I', r.t);
    execute format('create trigger streak_activity after %s on public.%I for each row %s execute function public.streak_activity()', r.ev, r.t, r.cond);
  end loop;
end $$;

-- Who already came back today, before this was here.
select count(public.streak_return(user_id, day)::text) from public.daily_listening
 where day >= current_date and not restored;
