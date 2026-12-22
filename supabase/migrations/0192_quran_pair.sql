-- =============================================================================
-- 0192_quran_pair.sql
-- المَحجّة البَيْضَاء — منظومة الحفظ, phase م6: the live recitation between two
-- companions (TRD 11). The database knows that it was asked for, answered and
-- held, and for how long: three writes for a session. Who waits, whose turn it
-- is, what is shown and marked: the coordinator's memory and the two phones.
--
--   quran_pair(p)         one student: ask, answer. Answers who the two are, and
--                         the edge function pair-session signs a ticket from it.
--   quran_pair_finish(p)  the coordinator's receipt, once (service role).
--   quran_pair_soon()     lectures of the next two days and how many are
--                         expected (service role).
--   quran_pair_called(…)  «your turn came», to one who closed the app (service role).
--   quran_pair_admin(p)   who did what on the admin page.
-- The requests themselves are in quran_pairs (0190). Needs 0190.
-- Append-only, idempotent. Rollback: supabase/rollbacks/0192_quran_pair.down.sql
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

create table if not exists public.quran_pair_log (
  id  bigint generated always as identity primary key,
  at  timestamptz not null default now(),
  who uuid references auth.users(id) on delete set null,
  op  text not null check (length(op) <= 20),
  x   jsonb not null default '{}'::jsonb check (octet_length(x::text) <= 2000)
);
comment on table public.quran_pair_log is 'What an admin did to the live recitations between companions. Kept a year (pruned by quran_pair_admin).';
create index if not exists quran_pair_log_who on public.quran_pair_log (who);
alter table public.quran_pair_log enable row level security;
revoke all on public.quran_pair_log from public, anon, authenticated;

-- p: { op: ask|yes|no|off|again, id, c (ask), first (ask) }.
-- Answers { id, a, b, u } for the ticket, or { why }:
--   gone · his (the other has just asked: its id) · limit · off (the feature is)
create or replace function public.quran_pair(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me   uuid := auth.uid();
  v_id   uuid := (p->>'id')::uuid;
  op     text := p->>'op';
  k      public.quran_companions;
  x      public.quran_pairs;
  v_mate uuid;
  v_girl boolean;
  v_name text;
begin
  if v_me is null or public.is_guest() then raise exception 'hifz: guest' using errcode = '42501'; end if;
  if not (public.hifz_flag_for_caller('hifz_enabled') and public.hifz_flag_for_caller('hifz_social_enabled') and public.hifz_flag_for_caller('hifz_pair_enabled')) then
    raise exception 'hifz: off' using errcode = '42501';
  end if;
  if v_id is null then return jsonb_build_object('why', 'gone'); end if;
  select c.* into k from public.quran_companion_slots s join public.quran_companions c on c.id = s.companion where s.user_id = v_me;
  if k.id is null then return jsonb_build_object('why', 'gone'); end if;
  v_mate := case when k.a = v_me then k.b else k.a end;
  -- One at a time for a companionship: two who ask in the same moment meet in one request.
  perform 1 from public.quran_companions c where c.id = k.id for update;
  select * into x from public.quran_pairs q where q.id = v_id and q.companion = k.id and q.due is null;

  if op = 'ask' then
    if (p->>'c')::uuid is distinct from k.id then return jsonb_build_object('why', 'gone'); end if;
    if x.id is null then
      if exists (select 1 from public.quran_pairs q where q.id = v_id) then return jsonb_build_object('why', 'gone'); end if;
      select * into x from public.quran_pairs q where q.companion = k.id and q.due is null and q.by_user = v_mate and q.st = 'ask' and q.at > now() - interval '5 minutes' order by q.at desc limit 1;
      if x.id is not null then return jsonb_build_object('why', 'his', 'id', x.id); end if;
      if (select count(*) from public.quran_pairs q where q.companion = k.id and q.by_user = v_me and q.due is null and q.at > now() - interval '1 day') >= 20 then return jsonb_build_object('why', 'limit'); end if;
      update public.quran_pairs q set st = 'no' where q.companion = k.id and q.by_user = v_me and q.due is null and q.st = 'ask';
      delete from public.quran_pairs q where q.companion = k.id and q.st <> 'done' and greatest(q.at, q.due) < now() - interval '30 days';
      insert into public.quran_pairs (id, companion, by_user, first) values (v_id, k.id, v_me, coalesce((p->>'first')::boolean, true)) returning * into x;
      select g.gender = 'female' into v_girl from public.profiles g where g.id = v_me;
      v_name := public.quran_companion_name(v_me);
      perform public.quran_companion_tell(v_mate, 'quran_pair_request', 'pair',
        case when v_girl then v_name || ' تطلب التسميع معكِ الآن' else v_name || ' يطلب التسميع معك الآن' end, 'ينتهي الطلب بعد خمس دقائق.', '/(student)/hifz/wait');
    elsif x.by_user <> v_me or x.st not in ('ask', 'yes') or x.at < now() - interval '3 hours' then
      return jsonb_build_object('why', 'gone');
    end if;

  elsif op = 'yes' then
    if x.id is null or x.by_user = v_me or not (x.st = 'yes' and x.at > now() - interval '3 hours' or x.st = 'ask' and x.at > now() - interval '5 minutes') then return jsonb_build_object('why', 'gone'); end if;
    update public.quran_pairs q set st = 'yes' where q.id = x.id and q.st = 'ask';

  elsif op = 'again' then   -- the phone lost what the coordinator gave it
    if x.id is null or not (x.st = 'yes' or x.by_user = v_me and x.st = 'ask') or x.at < now() - interval '3 hours' then return jsonb_build_object('why', 'gone'); end if;

  elsif op in ('no', 'off') then
    update public.quran_pairs q set st = 'no' where q.id = x.id and q.st = 'ask';
    return jsonb_build_object('why', null, 'no', x.id);
  else
    return jsonb_build_object('why', 'gone');
  end if;
  return jsonb_build_object('id', x.id, 'a', x.by_user, 'b', case when x.by_user = v_me then v_mate else v_me end, 'u', v_me);
end;
$$;

-- p: the receipt { id, a, b, from, to, sec, why }, its signature already checked. Sent twice = kept once.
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

-- [{ id: "<lesson>@<day>", at: ms, people }] — of the weekly schedule with its exceptions, and of the
-- lives announced for a time. People: the most present in the last five lives of the same section.
create or replace function public.quran_pair_soon()
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select (now() at time zone 'Asia/Riyadh')::date + n as on_ from generate_series(-1, 2) n),
  base as (
    select i.id, d.on_, i.section_id, i.start_time, e.kind, e.new_date, e.new_time
      from public.schedule_items i cross join lateral (select on_ from d union select e.occurs_on from public.schedule_exceptions e where e.item_id = i.id and e.new_date in (select on_ from d)) d
      left join public.schedule_exceptions e on e.item_id = i.id and e.occurs_on = d.on_
     where i.is_active and extract(dow from d.on_)::int = any (i.days)
  ),
  w as (
    select b.id::text || '@' || b.on_ as id, b.section_id, (coalesce(b.new_date, b.on_) + coalesce(b.new_time, b.start_time)) at time zone 'Asia/Riyadh' as at
      from base b where b.kind is distinct from 'cancelled'
    union all
    select s.id::text, s.section_id, s.scheduled_at from public.live_sessions s where s.status = 'scheduled'
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'at', (extract(epoch from w.at) * 1000)::bigint, 'title', (select t.title from public.sections t where t.id = w.section_id),
           'people', coalesce((select max(z.peak_listeners) from (select l.peak_listeners from public.live_sessions l where l.section_id = w.section_id and l.status = 'ended' order by l.ended_at desc limit 5) z), 0)) order by w.at), '[]'::jsonb)
    from w where w.at between now() - interval '1 hour' and now() + interval '48 hours';
$$;

-- One notification, for a wait that is going on; at night too: they asked for it just now.
create or replace function public.quran_pair_called(p_to uuid, p_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, type, title, body, data)
  select p_to, 'quran_pair_request', 'حان دوركما للتسميع', 'افتح التطبيق خلال دقيقة لتبدأ الجلسة.', jsonb_build_object('route', '/(student)/hifz/wait')
    from public.quran_pairs x join public.quran_companions c on c.id = x.companion
   where x.id = p_id and p_to in (c.a, c.b) and x.st = 'yes' and x.at > now() - interval '3 hours'
     and not exists (select 1 from public.notification_prefs n where n.user_id = p_to and n.type = 'quran_pair_request' and not n.enabled);
$$;

-- The admin alone. p: { op, x }: notes what is about to be done (op 'get': nothing), and answers the last thirty.
create or replace function public.quran_pair_admin(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if p->>'op' <> 'get' then
    insert into public.quran_pair_log (who, op, x) values (auth.uid(), p->>'op', coalesce(p->'x', '{}'::jsonb));
    delete from public.quran_pair_log l where l.at < now() - interval '1 year';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('at', extract(epoch from l.at)::bigint, 'op', l.op, 'x', l.x, 'who', coalesce(n.display_name, '')) order by l.id desc), '[]')
            from (select * from public.quran_pair_log order by id desc limit 30) l left join public.profiles n on n.id = l.who);
end;
$$;

revoke all on function public.quran_pair(jsonb), public.quran_pair_finish(jsonb), public.quran_pair_soon(), public.quran_pair_called(uuid, uuid), public.quran_pair_admin(jsonb) from public, anon, authenticated;
grant execute on function public.quran_pair(jsonb), public.quran_pair_admin(jsonb) to authenticated;
grant execute on function public.quran_pair_finish(jsonb), public.quran_pair_soon(), public.quran_pair_called(uuid, uuid) to service_role;
