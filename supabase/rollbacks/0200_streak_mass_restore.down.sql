-- Back to 0199: the mass restore is undone for whoever still has it (as admin_undo_streak_restore does),
-- and the reminders are 0199's. The record of the restores stays, marked undone. Notices already sent stay.
select cron.unschedule(jobid) from cron.job where jobname = 'streak-notices';
drop function if exists public.send_streak_notices();
drop table if exists public.streak_notices;

create temp table m_undo on commit drop as
select r.user_id, d.day from public.streak_restores r, unnest(r.days) d(day)
 where r.batch = '2026-12-26' and r.undone_at is null;
delete from public.daily_listening dl using m_undo m
 where dl.user_id = m.user_id and dl.day = m.day and dl.restored and dl.seconds_listened = 0 and dl.lecture_ids = '{}'::uuid[];
update public.daily_listening dl set restored = false, meaningful = dl.seconds_listened >= 120
  from m_undo m where dl.user_id = m.user_id and dl.day = m.day and dl.restored;
update public.streak_restores set undone_at = now() where batch = '2026-12-26' and undone_at is null;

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
