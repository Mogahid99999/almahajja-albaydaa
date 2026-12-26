-- =============================================================================
-- 0200_streak_mass_restore.sql
-- The owner's decision of 2026-12-26: everyone whose streak broke in the last 100 days gets it back.
--   · every run since the first break is joined; the days between are excused (restored, 0198), one
--     each streak_gap() days, which is all it takes to join: they are never counted;
--   · each restore is a streak_restores row with no admin and batch = '2026-12-26', so it is undone
--     from the user's page or, all together, by the rollback;
--   · someone who has not come back since is reminded once, the day before it breaks again, not on
--     the seven days of 0199;
--   · streak_notices: who is to be told, and send_streak_notices() that tells them once (the inbox
--     and the push behind it). Filled and scheduled by hand on production: scripts/streak/notices.sql.
-- Append-only, idempotent. Rollback: supabase/rollbacks/0200_streak_mass_restore.down.sql.
-- =============================================================================
alter table public.streak_restores add column if not exists batch text;

do $$
begin
  if exists (select 1 from public.streak_restores where batch = '2026-12-26') then return; end if;

  create temp table m_runs on commit drop as
  select user_id, min(day) as f, max(day) as l, count(*) filter (where counts) as n
    from (select user_id, day, counts, sum(brk) over (partition by user_id order by day) as i
            from (select user_id, day, (not restored or seconds_listened >= 120) as counts,
                         case when day - lag(day) over (partition by user_id order by day) > public.streak_gap() then 1 else 0 end as brk
                    from public.daily_listening where meaningful and day <= current_date) a) b
   group by user_id, i;

  -- The first run that broke in the window (it broke streak_gap() + 1 days after its last day).
  create temp table m_who on commit drop as
  select user_id, min(l) as last_day, public.streak_for_user(user_id) as before
    from m_runs
   where n > 0 and l < current_date - public.streak_gap() and l + public.streak_gap() + 1 >= current_date - 100
   group by user_id;

  create temp table m_days on commit drop as
  with ends as (
    select r.user_id, r.l, lead(r.f) over (partition by r.user_id order by r.f) as next_f
      from m_runs r join m_who w on w.user_id = r.user_id and r.l >= w.last_day
  )
  select user_id, d::date as day
    from ends, generate_series(l + public.streak_gap(), coalesce(next_f, current_date) - 1, make_interval(days => public.streak_gap())) d
  union
  select user_id, current_date - 1 from ends where next_f is null and l < current_date - public.streak_gap();

  create temp table m_made on commit drop as select user_id, day from m_days limit 0;
  with made as (
    insert into public.daily_listening as dl (user_id, day, seconds_listened, meaningful, restored)
    select user_id, day, 0, true, true from m_days
    on conflict (user_id, day) do update set meaningful = true, restored = true where not dl.meaningful
    returning dl.user_id, dl.day
  )
  insert into m_made select * from made;

  insert into public.streak_restores (user_id, last_day, days, before_days, after_days, batch)
  select w.user_id, w.last_day, d.days, w.before, public.streak_for_user(w.user_id), '2026-12-26'
    from m_who w join (select user_id, array_agg(day order by day) as days from m_made group by user_id) d using (user_id);
end $$;

-- ── Told once ───────────────────────────────────────────────────────────────
create table if not exists public.streak_notices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sent_at timestamptz
);
alter table public.streak_notices enable row level security;  -- no policies: the server only
revoke all on public.streak_notices from public, anon, authenticated;

create or replace function public.send_streak_notices()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  with due as (
    update public.streak_notices set sent_at = now() where sent_at is null returning user_id
  ),
  who as (
    select d.user_id, public.streak_for_user(d.user_id) as n
      from due d
      left join public.notification_prefs np on np.user_id = d.user_id and np.type = 'streak_reminder'
     where coalesce(np.enabled, true)
  )
  insert into public.notifications (user_id, type, title, body, data)
  select user_id, 'streak_reminder', 'تمت استعادة مداومتك',
         case when n < 3 then 'أعدنا لك مداومتك. واصلها اليوم ولو بقدرٍ يسير.'
              else 'مداومتك الآن ' || translate(n::text, '0123456789', '٠١٢٣٤٥٦٧٨٩')
                   || case when n % 100 between 3 and 10 then ' أيام' else ' يومًا' end || '. واصلها اليوم ولو بقدرٍ يسير.' end,
         jsonb_build_object('route', '/(student)/journey')
    from who where n > 0;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.send_streak_notices() from public, anon, authenticated;

-- 0199, with the excused left alone.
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
      from (select user_id, max(day) as last_day, (array_agg(restored order by day desc))[1] as excused from public.daily_listening
             where meaningful and day between current_date - (c_gap + c_win) and current_date
             group by user_id) l
      join public.profiles p on p.id = l.user_id
      left join public.notification_prefs np
        on np.user_id = p.id and np.type = 'streak_reminder'
     where p.role = 'student'
       and coalesce(np.enabled, true)
       and current_date - l.last_day in (1, 2, c_gap - 1, c_gap, c_gap + 1, c_gap + (c_win + 1) / 2, c_gap + c_win)
       -- Not back since the days were excused: one reminder, the day before it breaks.
       and (not l.excused or current_date - l.last_day = c_gap - 1)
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
