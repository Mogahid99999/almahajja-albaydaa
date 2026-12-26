-- Production only, once, after 0200. Registered students whose streak came back: by 0200, or by
-- 0199 (nothing by the old rule, something now). A guest's app shows no streak: not told.
-- Sent at 09:00 Riyadh by a job that removes itself.
insert into public.streak_notices (user_id)
select x.user_id from (
  select user_id from public.streak_restores where batch = '2026-12-26' and undone_at is null
  union
  select user_id from (
    select dl.user_id, max(dl.day) as last_old from public.daily_listening dl
      left join public.streak_day_backfill b on b.user_id = dl.user_id and b.day = dl.day
     where dl.meaningful and not dl.restored and b.user_id is null group by dl.user_id
    union all
    select user_id, null from public.streak_day_backfill group by user_id
  ) o group by user_id having coalesce(max(last_old), '-infinity') < date '2026-12-24'
) x
join auth.users u on u.id = x.user_id and not coalesce(u.is_anonymous, false)
join public.profiles p on p.id = x.user_id and p.role = 'student'
where public.streak_for_user(x.user_id) > 0
on conflict do nothing;
select cron.schedule('streak-notices', '0 6 * * *', $$ select public.send_streak_notices(); select cron.unschedule('streak-notices'); $$);
select count(*) as to_be_told from public.streak_notices where sent_at is null;
