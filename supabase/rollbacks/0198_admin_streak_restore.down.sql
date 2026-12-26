-- Back to before 0198. The restores still standing are undone first (their empty days go), so no
-- run keeps days nobody did. The log is renamed, not dropped.
drop function if exists public.admin_user_streak(uuid);
drop function if exists public.admin_restore_streak(uuid, date);
drop function if exists public.admin_undo_streak_restore(bigint);

CREATE OR REPLACE FUNCTION public.get_journey_summary(p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(completed_lectures bigint, total_seconds bigint, current_streak integer, longest_streak integer, active_days integer, week_metric goal_metric, week_target integer, week_current integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with active as (
    select day as d from public.daily_listening
     where user_id = auth.uid() and meaningful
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
    select count(*) as len from grp group by island
  ),
  wk as (select * from public.get_week_progress(p_today))
  select
    (select count(*) from public.user_lecture_progress p
       where p.user_id = auth.uid() and p.completed)::bigint,
    (select coalesce(sum(seconds_listened), 0) from public.daily_listening
       where user_id = auth.uid())::bigint,
    public.get_current_streak(p_today),
    (select coalesce(max(len), 0)::int from runs),
    (select count(*)::int from active),
    (select metric  from wk),
    (select target  from wk),
    (select current from wk);
$function$;

CREATE OR REPLACE FUNCTION public.streak_for_user(p_user_id uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with today as (
    select public.clamp_client_day(p_today) as t
  ),
  active as (
    select day as d from public.daily_listening
     where user_id = p_user_id and meaningful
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
  select coalesce(
    (select len::int from runs, today
      where last_day >= today.t - 2
      order by last_day desc
      limit 1),
    0
  );
$function$;

delete from public.daily_listening where restored and seconds_listened = 0 and lecture_ids = '{}'::uuid[];
update public.daily_listening set meaningful = seconds_listened >= 120 where restored;
alter table public.daily_listening drop column if exists restored;
alter table if exists public.streak_restores rename to streak_restores_0198;
