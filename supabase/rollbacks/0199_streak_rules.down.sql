-- Back to the rules before 0199 (0198 stays). The days it added are removed exactly: a row it made goes
-- if nothing else was put in it, a row it raised returns to its own measure. Days earned since then
-- (lives, memorization, reading) are the student's and stay. The record is renamed, not dropped.
drop trigger if exists streak_activity on public.daily_listening;
drop trigger if exists streak_activity on public.live_attendance;
drop trigger if exists streak_activity on public.quiz_attempts;
drop trigger if exists streak_activity on public.lecture_benefits;
drop trigger if exists streak_activity on public.lecture_notes;
drop trigger if exists streak_activity on public.lecture_bookmarks;
drop trigger if exists streak_activity on public.questions;
drop trigger if exists streak_activity on public.hifz_events;
drop trigger if exists streak_activity on public.hifz_docs;
drop trigger if exists streak_activity on public.quran_days;

delete from public.daily_listening d using public.streak_day_backfill b
 where b.made and d.user_id = b.user_id and d.day = b.day and d.seconds_listened = 0 and d.lecture_ids = '{}'::uuid[];
update public.daily_listening d set meaningful = d.seconds_listened >= 120
  from public.streak_day_backfill b
 where d.user_id = b.user_id and d.day = b.day and d.seconds_listened < 120
   and not exists (select 1 from public.user_lecture_progress p where p.user_id = d.user_id and p.completed and p.completion_source is distinct from 'live'
                    and p.lecture_id = any (d.lecture_ids) and p.completed_at >= b.at);
alter table public.streak_day_backfill rename to streak_day_backfill_0199;

CREATE OR REPLACE FUNCTION public.apply_meaningful_activity(p_lecture_id uuid, p_seconds integer, p_completed boolean, p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_uid          uuid := auth.uid();
  v_seconds      integer;
  v_lectures     integer;
  v_meaningful   boolean;
  v_last         date;
  v_gap          integer;
  v_cooldown_ok  boolean;
  v_streak_before integer;
  v_fill         date;
  v_broke_at     date;
  v_completed_in_window integer;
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
    end;

  select seconds_listened, coalesce(cardinality(lecture_ids), 0), meaningful
    into v_seconds, v_lectures, v_meaningful
    from public.daily_listening
   where user_id = v_uid and day = p_day;

  -- Flip the day to meaningful once it crosses the bar (≥120s listened or a
  -- completion) — a day counts toward the streak exactly as in 0014/0044.
  if not v_meaningful and (coalesce(p_completed, false) or v_seconds >= 120) then
    update public.daily_listening set meaningful = true
     where user_id = v_uid and day = p_day;
    v_meaningful := true;
  end if;

  -- Recovery is completion-driven (≥2 fully-completed lessons), so ONLY a
  -- completion can move the window toward the bar — skip plain listening ticks and
  -- days that never became meaningful. v_last excludes p_day (day < p_day), so the
  -- 3–5-day gap stays open across the whole session.
  if not v_meaningful then return; end if;
  if not coalesce(p_completed, false) then return; end if;

  select max(day) into v_last from public.daily_listening
   where user_id = v_uid and meaningful and day < p_day;
  if v_last is null then return; end if;

  v_gap := p_day - v_last;
  if v_gap < 3 or v_gap > 5 then return; end if;  -- alive, or past the window

  select (recovered_at is null or recovered_at < now() - interval '30 days')
    into v_cooldown_ok
    from public.streak_recovery_state where user_id = v_uid;
  if not coalesce(v_cooldown_ok, true) then return; end if;

  -- Compensatory bar (V10): ≥ 2 lessons FULLY COMPLETED inside the window that
  -- opened when the streak broke — broke_at (= last meaningful day + 3) onward.
  v_broke_at := v_last + 3;
  select count(*) into v_completed_in_window
    from public.user_lecture_progress
   where user_id = v_uid and completed
     and completed_at >= v_broke_at::timestamptz;
  if coalesce(v_completed_in_window, 0) < 2 then return; end if;

  -- The streak as it stood when it broke = the island ending at v_last.
  with active as (
    select day as d from public.daily_listening
     where user_id = v_uid and meaningful and day <= v_last
  ),
  gaps as (
    select d,
           case when d - lag(d) over (order by d) > 2 then 1 else 0 end as brk
      from active
  ),
  grp as (
    select d, sum(brk) over (order by d) as island from gaps
  ),
  runs as (
    select count(*) as len, max(d) as last_day from grp group by island
  )
  select len::int into v_streak_before from runs where last_day = v_last;

  v_fill := v_last + 2;
  while v_fill < p_day loop
    insert into public.daily_listening (user_id, day, seconds_listened, lecture_ids, meaningful)
    values (v_uid, v_fill, 1, '{}'::uuid[], true)
    on conflict (user_id, day) do update set meaningful = true;
    v_fill := v_fill + 2;
  end loop;

  insert into public.streak_recovery_state (user_id, broke_at, streak_before, recovered_at)
  values (v_uid, v_last + 3, v_streak_before, now())
  on conflict (user_id) do update set
    broke_at      = excluded.broke_at,
    streak_before = excluded.streak_before,
    recovered_at  = excluded.recovered_at;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.dispatch_streak_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_local_hour     integer := extract(hour from now() + interval '3 hours')::int;
  v_local_midnight timestamptz := date_trunc('day', now() + interval '3 hours') - interval '3 hours';
  v_bank text[] := array[
    'أنجز ولو اليسير اليوم حتى لا تفقد مداومتك',
    'حافظ على مداومتك، ولو بدرسٍ قصير',
    'بقيت خطوةٌ صغيرة لتُبقي مداومتك اليوم',
    'مداومتك أمانة، أكمل اليوم ولو قليلاً، ولك الأجر',
    'لا تدع مداومتك تنقطع، يسيرٌ يكفي'
  ];
  r             record;
  v_streak      integer;
  v_last        date;
  v_gap         integer;
  v_cooldown_ok boolean;
  v_title       text;
begin
  if v_local_hour >= 23 or v_local_hour < 5 then
    return;  -- quiet hours — never nudge at night
  end if;

  for r in
    select p.id as user_id
      from public.profiles p
      left join public.notification_prefs np
        on np.user_id = p.id and np.type = 'streak_reminder'
     where p.role = 'student'
       and coalesce(np.enabled, true)
       -- 0154: a nudge (streak ≥ 1 needs a meaningful day ≥ today-2; recovery
       -- needs one 3–5 days back) is impossible without a meaningful day in
       -- the last 5 days — skip everyone else up front.
       and p.id in (
         select dl0.user_id from public.daily_listening dl0
          where dl0.meaningful and dl0.day >= current_date - 5
       )
       and not exists (  -- today already counted → nothing to save
         select 1 from public.daily_listening dl
          where dl.user_id = p.id and dl.day = current_date and dl.meaningful
       )
       and not exists (  -- once per user per (local) day
         select 1 from public.push_outbox n
          where n.user_id = p.id
            and n.type = 'streak_reminder'
            and n.created_at >= v_local_midnight
       )
  loop
    v_streak := public.streak_for_user(r.user_id);

    if v_streak >= 1 then
      v_title := v_bank[1 + floor(random() * array_length(v_bank, 1))::int];
    else
      select max(day) into v_last
        from public.daily_listening
       where user_id = r.user_id and meaningful and day < current_date;
      if v_last is null then continue; end if;
      v_gap := current_date - v_last;
      if v_gap < 3 or v_gap > 5 then continue; end if;
      select coalesce(
        (select recovered_at is null or recovered_at < now() - interval '30 days'
           from public.streak_recovery_state where user_id = r.user_id),
        true
      ) into v_cooldown_ok;
      if not v_cooldown_ok then continue; end if;
      v_title := 'يمكنك استعادة مداومتك اليوم، فبادر قبل أن تفوت';
    end if;

    insert into public.push_outbox (user_id, type, title, body, data)
    values (
      r.user_id, 'streak_reminder', v_title, '',
      jsonb_build_object('route', '/(student)')
    );
  end loop;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.get_streak_status(p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(current_streak integer, today_counted boolean, recovery_available boolean, recovery_days_left integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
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
    select (lp.d is not null
            and (today.t - lp.d) between 3 and 5
            and c.ok) as available,
           case when lp.d is null then 0
                else greatest(0, least(3, (lp.d + 5) - today.t + 1))
           end as days_left
      from last_prev lp, cool c, today
  )
  select
    public.get_current_streak(today.t),
    exists (select 1 from public.daily_listening
             where user_id = auth.uid() and day = today.t and meaningful),
    w.available,
    case when w.available then w.days_left else 0 end
  from win w, today;
$function$
;
CREATE OR REPLACE FUNCTION public.record_quran_wird_day(p_day date DEFAULT CURRENT_DATE)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
  on conflict (user_id, day) do update set meaningful = true
   where public.daily_listening.meaningful is distinct from true;
end;
$function$
;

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
    values (v_me, (r->>0)::int, (((r->>1)::int & 127) | v_pf)::smallint,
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
           case when d - lag(d) over (order by d) > 2 then 1 else 0 end as brk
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
      where last_day >= today.t - 2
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
           case when d - lag(d) over (order by d) > 2 then 1 else 0 end as brk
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
        from (select d, real, case when d - lag(d) over (order by d) > 2 then 1 else 0 end as brk from active) g
    ),
    runs as (
      select min(d) as first_day, max(d) as last_day, count(*) filter (where real) as days from grp group by island
    ),
    broken as (
      select r.*, (select sum(n.days) from runs n where n.last_day >= r.last_day) as after
        from runs r
       where r.last_day < current_date - 2 and r.last_day >= current_date - 90 and r.days > 0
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
  if p_last_day is null or p_last_day >= current_date - 2 or p_last_day < current_date - 90
     or not exists (select 1 from public.daily_listening where user_id = p_user and day = p_last_day and meaningful)
     or exists (select 1 from public.daily_listening where user_id = p_user and meaningful and day in (p_last_day + 1, p_last_day + 2)) then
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

drop function if exists public.streak_activity();
drop function if exists public.streak_return(uuid, date);
drop function if exists public.streak_day(uuid, date);
drop function if exists public.streak_gap();
drop function if exists public.streak_window();
