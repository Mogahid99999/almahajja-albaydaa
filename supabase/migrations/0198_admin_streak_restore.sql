-- =============================================================================
-- 0198_admin_streak_restore.sql
-- «إرجاع المداومة» from the user's page in the admin dashboard. The admin picks a broken run; every
-- missing day between its last day and yesterday is excused, so the run and what came after it are
-- one again. Excused days hold the run together and are never counted: the student gets back the
-- days they really did, no more. Each restore is kept in streak_restores and can be undone.
-- Append-only, idempotent. Rollback: supabase/rollbacks/0198_admin_streak_restore.down.sql.
-- =============================================================================

-- A constant default: no rewrite of the table.
alter table public.daily_listening add column if not exists restored boolean not null default false;
comment on column public.daily_listening.restored is 'Excused by an admin (0198): joins the run, is not counted.';

create table if not exists public.streak_restores (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  admin_id    uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  last_day    date not null,             -- the last day of the run that was brought back
  days        date[] not null,           -- the days excused by this restore
  before_days integer not null,
  after_days  integer not null,
  undone_at   timestamptz,
  undone_by   uuid references auth.users(id) on delete set null
);
create index if not exists streak_restores_user_idx on public.streak_restores (user_id, id desc);
alter table public.streak_restores enable row level security;  -- no policies: the functions below only
revoke all on public.streak_restores from public, anon, authenticated;

-- As in 0090, with the excused days left out of the count. An excused day the student later proves
-- (listening that arrives late from a phone that was offline) counts.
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

-- What the page shows: the run now, the broken runs of the last 90 days that can come back (with
-- what the student would have after it), and the restores already made.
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

create or replace function public.admin_undo_streak_restore(p_id bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r public.streak_restores%rowtype;
begin
  if not public.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into r from public.streak_restores where id = p_id and undone_at is null for update;
  if not found then raise exception 'أُلغي هذا الإرجاع من قبل' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('streak:' || r.user_id::text, 0));

  -- An empty excused day goes; one with listening in it stays, back to its own measure.
  delete from public.daily_listening
   where user_id = r.user_id and day = any (r.days) and restored and seconds_listened = 0 and lecture_ids = '{}'::uuid[];
  update public.daily_listening set restored = false, meaningful = seconds_listened >= 120
   where user_id = r.user_id and day = any (r.days) and restored;
  update public.streak_restores set undone_at = now(), undone_by = auth.uid() where id = p_id;
  return public.streak_for_user(r.user_id);
end;
$$;

revoke all on function public.admin_user_streak(uuid), public.admin_restore_streak(uuid, date), public.admin_undo_streak_restore(bigint) from public, anon;
grant execute on function public.admin_user_streak(uuid), public.admin_restore_streak(uuid, date), public.admin_undo_streak_restore(bigint) to authenticated;
