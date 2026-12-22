-- =============================================================================
-- 0193_quran_admin.sql
-- المَحجّة البَيْضَاء — «القرآن الكريم» in the admin dashboard: one place for the
-- analytics of the mushaf and the memorization module, their content and their servers.
--
-- What is new, and why:
--   quran_days        one row per account per day of use, with bits of what was used.
--                     Guests are counted here (their anonymous account) and nowhere else:
--                     no record of theirs leaves the phone. The phone sends what it has
--                     at most a few times a day; a day missed offline is sent later.
--   quran_audio_days  listening per reciter per account per day: seconds, downloads, errors.
--   quran_touch(p)    the only way in for both. The same batch twice is counted once.
--   quran_suras / quran_juz   reference: where each starts (from the app's own layout).
--   quran_content     an admin may withdraw a ready-made exam or a group of similar ayat,
--                     and mark its review. The text itself is never stored or edited here.
--   quran_reciters    an admin may enable, withdraw, rename, order or make default a reciter
--                     of the catalog on our server, without an app update.
--   quran_admin_log   what admins changed in the two above.
--   quran_pairs.why   how a live recitation ended (from its signed receipt).
--   admin_quran_*     the analytics: read-only, admins only. No note, recording, private
--                     message or companion summary is ever read.
--
-- Bits of quran_days.f: 1 mushaf · 2 opened memorization · 4 began a session ·
--   8 saved a session · 16 an exam · 32 listened · 64 live recitation ·
--   4096 Android · 8192 iPhone · 16384 web.
-- Days: the phone's own day (as hifz_events.day), days since 1970-01-01.
--
-- Classes: quran_days, quran_audio_days = business facts (kept; rows go with the account).
--   quran_touch_last = operational (one row per account, replaced). quran_admin_log: a year.
-- Size: about 60 bytes a row with its index → 1,000 people a day ≈ 2 MB a month.
--
-- Backfill: days of memorization already recorded (hifz_events) and the first and last
-- day each account opened the mushaf (mushaf_usage). Nothing more existed before.
--
-- Append-only, idempotent. Rollback: supabase/rollbacks/0193_quran_admin.down.sql.
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

-- ── Reference ───────────────────────────────────────────────────────────────
create table if not exists public.quran_suras (s smallint primary key, a integer not null, b integer not null);
create table if not exists public.quran_juz   (j smallint primary key, a integer not null, b integer not null);
insert into public.quran_suras (s, a, b) values (1,0,7),(2,7,293),(3,293,493),(4,493,669),(5,669,789),(6,789,954),(7,954,1160),(8,1160,1235),(9,1235,1364),(10,1364,1473),(11,1473,1596),(12,1596,1707),(13,1707,1750),(14,1750,1802),(15,1802,1901),(16,1901,2029),(17,2029,2140),(18,2140,2250),(19,2250,2348),(20,2348,2483),(21,2483,2595),(22,2595,2673),(23,2673,2791),(24,2791,2855),(25,2855,2932),(26,2932,3159),(27,3159,3252),(28,3252,3340),(29,3340,3409),(30,3409,3469),(31,3469,3503),(32,3503,3533),(33,3533,3606),(34,3606,3660),(35,3660,3705),(36,3705,3788),(37,3788,3970),(38,3970,4058),(39,4058,4133),(40,4133,4218),(41,4218,4272),(42,4272,4325),(43,4325,4414),(44,4414,4473),(45,4473,4510),(46,4510,4545),(47,4545,4583),(48,4583,4612),(49,4612,4630),(50,4630,4675),(51,4675,4735),(52,4735,4784),(53,4784,4846),(54,4846,4901),(55,4901,4979),(56,4979,5075),(57,5075,5104),(58,5104,5126),(59,5126,5150),(60,5150,5163),(61,5163,5177),(62,5177,5188),(63,5188,5199),(64,5199,5217),(65,5217,5229),(66,5229,5241),(67,5241,5271),(68,5271,5323),(69,5323,5375),(70,5375,5419),(71,5419,5447),(72,5447,5475),(73,5475,5495),(74,5495,5551),(75,5551,5591),(76,5591,5622),(77,5622,5672),(78,5672,5712),(79,5712,5758),(80,5758,5800),(81,5800,5829),(82,5829,5848),(83,5848,5884),(84,5884,5909),(85,5909,5931),(86,5931,5948),(87,5948,5967),(88,5967,5993),(89,5993,6023),(90,6023,6043),(91,6043,6058),(92,6058,6079),(93,6079,6090),(94,6090,6098),(95,6098,6106),(96,6106,6125),(97,6125,6130),(98,6130,6138),(99,6138,6146),(100,6146,6157),(101,6157,6168),(102,6168,6176),(103,6176,6179),(104,6179,6188),(105,6188,6193),(106,6193,6197),(107,6197,6204),(108,6204,6207),(109,6207,6213),(110,6213,6216),(111,6216,6221),(112,6221,6225),(113,6225,6230),(114,6230,6236) on conflict do nothing;
insert into public.quran_juz (j, a, b) values (1,0,148),(2,148,259),(3,259,385),(4,385,516),(5,516,640),(6,640,750),(7,750,899),(8,899,1041),(9,1041,1200),(10,1200,1327),(11,1327,1478),(12,1478,1648),(13,1648,1802),(14,1802,2029),(15,2029,2214),(16,2214,2483),(17,2483,2673),(18,2673,2875),(19,2875,3214),(20,3214,3385),(21,3385,3563),(22,3563,3732),(23,3732,4089),(24,4089,4264),(25,4264,4510),(26,4510,4705),(27,4705,5104),(28,5104,5241),(29,5241,5672),(30,5672,6236) on conflict do nothing;
alter table public.quran_suras enable row level security;
alter table public.quran_juz   enable row level security;
revoke all on public.quran_suras, public.quran_juz from public, anon, authenticated;

-- ── Activity ────────────────────────────────────────────────────────────────
create table if not exists public.quran_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     integer not null,
  f       smallint not null default 0,
  s_ok    smallint not null default 0,   -- syncs of the memorization record that went through
  s_fail  smallint not null default 0,   -- and that failed
  s_ms    integer not null default 0,    -- their time, added up (ms)
  primary key (user_id, day)
);
create index if not exists quran_days_day on public.quran_days (day);

create table if not exists public.quran_audio_days (
  day     integer not null,
  reciter text not null check (length(reciter) <= 32),
  user_id uuid not null references auth.users(id) on delete cascade,
  sec     integer not null default 0,
  dl      integer not null default 0,    -- files downloaded
  kb      integer not null default 0,    -- their size
  err     integer not null default 0,    -- playing or downloading failed
  primary key (day, reciter, user_id)
);
create index if not exists quran_audio_days_u on public.quran_audio_days (user_id);

create table if not exists public.quran_touch_last (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id      uuid not null
);

alter table public.quran_days       enable row level security;
alter table public.quran_audio_days enable row level security;
alter table public.quran_touch_last enable row level security;
revoke all on public.quran_days, public.quran_audio_days, public.quran_touch_last from public, anon, authenticated;

create index if not exists hifz_events_day on public.hifz_events (day, kind);

-- p: { id, pf: a|i|w, d: [[day, bits, ok, fail, ms]], a: [[day, reciter, sec, dl, kb, err]] }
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
revoke all on function public.quran_touch(jsonb) from public, anon;
grant execute on function public.quran_touch(jsonb) to authenticated;

-- The phones already released keep calling this: their opening of the mushaf now also counts the day.
create or replace function public.touch_mushaf_open()
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return; end if;
  insert into public.mushaf_usage as m (user_id) values (v_uid)
  on conflict (user_id) do update set last_opened_at = now()
   where (m.last_opened_at at time zone 'Asia/Riyadh')::date <> (now() at time zone 'Asia/Riyadh')::date;
  insert into public.quran_days as d (user_id, day, f)
  values (v_uid, (now() at time zone 'Asia/Riyadh')::date - date '1970-01-01', 1)
  on conflict (user_id, day) do update set f = d.f | 1 where d.f & 1 = 0;
end;
$$;
revoke all on function public.touch_mushaf_open() from public, anon;
grant execute on function public.touch_mushaf_open() to authenticated;

-- Backfill (once; adding bits twice changes nothing).
insert into public.quran_days as d (user_id, day, f)
select hu.user_id, e.day, bit_or(case when e.kind = 8 then 16 when e.kind in (1, 2, 3, 4) then 12 else 2 end)::smallint
  from public.hifz_events e join public.hifz_users hu on hu.u = e.u
 where not e.deleted
 group by hu.user_id, e.day
on conflict (user_id, day) do update set f = d.f | excluded.f;
insert into public.quran_days as d (user_id, day, f)
select distinct user_id, x, 1::smallint
  from public.mushaf_usage m,
       lateral (values ((m.first_opened_at at time zone 'Asia/Riyadh')::date - date '1970-01-01'),
                       ((m.last_opened_at  at time zone 'Asia/Riyadh')::date - date '1970-01-01')) v(x)
on conflict (user_id, day) do update set f = d.f | 1;

-- ── Content an admin controls ───────────────────────────────────────────────
create table if not exists public.quran_content (
  kind   text not null check (kind in ('exam', 'similar')),
  key    text not null check (length(key) between 1 and 64),
  off    boolean not null default false,
  review text not null default 'new' check (review in ('new', 'ok', 'fix')),
  note   text check (length(note) <= 500),
  by_user uuid references auth.users(id) on delete set null,
  at     timestamptz not null default now(),
  primary key (kind, key)
);
create table if not exists public.quran_reciters (
  id        text primary key check (id ~ '^[a-z0-9-]{2,32}$'),
  enabled   boolean,                     -- null: as the catalog says
  name      text check (length(name) between 1 and 79),
  sort      smallint,
  checked   text check (length(checked) <= 32),   -- the version whose files were found complete
  by_user   uuid references auth.users(id) on delete set null,
  at        timestamptz not null default now()
);
create table if not exists public.quran_admin_log (
  id  bigint generated always as identity primary key,
  at  timestamptz not null default now(),
  who uuid references auth.users(id) on delete set null,
  op  text not null check (length(op) <= 20),
  x   jsonb not null default '{}'::jsonb check (octet_length(x::text) <= 2000)
);
create index if not exists quran_admin_log_at on public.quran_admin_log (at);
alter table public.quran_content   enable row level security;
alter table public.quran_reciters  enable row level security;
alter table public.quran_admin_log enable row level security;
revoke all on public.quran_content, public.quran_reciters, public.quran_admin_log from public, anon, authenticated;
-- One default reciter at most: kept in app_config, like the other switches.
insert into public.app_config (key, value) values ('quran_default_reciter', '') on conflict (key) do nothing;

-- ── Live recitation: how it ended ───────────────────────────────────────────
alter table public.quran_pairs add column if not exists why text check (length(why) <= 12);

create or replace function public.quran_pair_finish(p jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  x     public.quran_pairs;
  v_sec integer := greatest(0, least((p->>'sec')::int, (p->>'to')::int - (p->>'from')::int));
  v_day integer := (to_timestamp((p->>'from')::bigint) at time zone 'Asia/Riyadh')::date - date '1970-01-01';
begin
  update public.quran_pairs q set st = 'done', sec = v_sec, day = v_day, why = left(nullif(p->>'why', ''), 12)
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

-- ── app_open: what is withdrawn, and the reciters as the admin set them ─────
create or replace function public.hifz_open()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'enabled', f.on_,
    'social',  f.on_ and public.hifz_flag_for_caller('hifz_social_enabled'),
    'pair',    f.on_ and public.hifz_flag_for_caller('hifz_pair_enabled'))
    || coalesce((select jsonb_build_object('rev', u.rev) from public.hifz_users u where f.on_ and u.user_id = auth.uid()), '{}'::jsonb)
    || case when f.on_ then jsonb_strip_nulls(jsonb_build_object(
         'off', (select jsonb_object_agg(k.kind, k.keys) from (select c.kind, jsonb_agg(c.key) keys from public.quran_content c where c.off group by c.kind) k),
         'rc',  (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', r.id, 'on', r.enabled, 'name', r.name, 'sort', r.sort, 'v', r.checked))) from public.quran_reciters r),
         'rd',  (select nullif(value, '') from public.app_config where key = 'quran_default_reciter')))
       else '{}'::jsonb end
    from (select public.hifz_flag_for_caller('hifz_enabled') as on_) f;
$$;
revoke all on function public.hifz_open() from public, anon;
grant execute on function public.hifz_open() to authenticated, service_role;

-- ── Helpers of the analytics (not callable by clients) ──────────────────────
create or replace function public.quran_n(m int4multirange)
returns integer language sql immutable parallel safe set search_path = public as $$
  select coalesce(sum(upper(r) - lower(r)), 0)::int from unnest(m) r;
$$;
-- p: { from, to (YYYY-MM-DD), who: all|reg|guest, pf: a|i|w }. Without dates: everything.
create or replace function public.quran_span(p jsonb, out d0 integer, out d1 integer, out who text, out pf integer)
language plpgsql stable set search_path = public as $$
begin
  d1 := coalesce(nullif(p->>'to', '')::date, (now() at time zone 'Asia/Riyadh')::date) - date '1970-01-01';
  d0 := coalesce(nullif(p->>'from', '')::date, date '2025-01-01') - date '1970-01-01';
  if d0 > d1 then d0 := d1; end if;
  if d1 - d0 > 1500 then d0 := d1 - 1500; end if;
  who := case when p->>'who' in ('reg', 'guest') then p->>'who' else 'all' end;
  pf := case p->>'pf' when 'a' then 4096 when 'i' then 8192 when 'w' then 16384 else 0 end;
end;
$$;
create or replace function public.quran_act(d0 integer, d1 integer, who text, pf integer)
returns table (user_id uuid, day integer, f integer, g boolean)
language sql stable security definer set search_path = public as $$
  select d.user_id, d.day, d.f::int, coalesce(u.is_anonymous, false)
    from public.quran_days d join auth.users u on u.id = d.user_id
   where d.day between d0 and d1
     and (who = 'all' or (who = 'guest') = coalesce(u.is_anonymous, false))
     and (pf = 0 or d.f & pf <> 0);
$$;
-- The memorization record of registered students in a period (guests have none here).
create or replace function public.quran_ev(d0 integer, d1 integer, who text)
returns table (user_id uuid, id uuid, day integer, kind smallint, dur integer, self smallint, rp smallint,
               nw int4multirange, ks int4multirange, pr int4multirange, rm int4multirange, exam jsonb, n integer, at bigint)
language sql stable security definer set search_path = public as $$
  select hu.user_id, e.id, e.day::int, e.kind, e.dur, e.self, e.rp, e.nw, e.ks, e.pr, e.rm, e.x->'exam', (e.x->>'n')::int, e.edited_at
    from public.hifz_events e join public.hifz_users hu on hu.u = e.u
   where who <> 'guest' and not e.deleted and e.day between d0 and d1;
$$;
create or replace function public.quran_kpi(d0 integer, d1 integer, who text, pf integer)
returns jsonb language sql stable security definer set search_path = public as $$
  with a as (select * from public.quran_act(d0, d1, who, pf)),
  u as (select a.user_id, bit_or(a.f) f, bool_or(a.g) g from a group by a.user_id),
  first as (select d.user_id, min(d.day) d from public.quran_days d join u using (user_id) group by d.user_id),
  ev as (select * from public.quran_ev(d0, d1, who))
  select jsonb_build_object(
    'users', (select count(*) from u), 'guests', (select count(*) from u where g),
    'mushaf', (select count(*) from u where f & 1 <> 0), 'hifz', (select count(*) from u where f & 126 <> 0),
    'both', (select count(*) from u where f & 1 <> 0 and f & 126 <> 0),
    'opened', (select count(*) from u where f & 2 <> 0), 'used', (select count(*) from u where f & 124 <> 0),
    'started', (select count(*) from u where f & 12 <> 0), 'done', (select count(*) from u where f & 8 <> 0),
    'examined', (select count(*) from u where f & 16 <> 0), 'listened', (select count(*) from u where f & 32 <> 0),
    'paired', (select count(*) from u where f & 64 <> 0),
    'new', (select count(*) from first where d >= d0), 'back', (select count(*) from first where d < d0),
    'days', (select count(*) from a),
    'sessions', (select count(*) from ev where kind in (1, 2, 3, 4)),
    'memo', (select count(*) from ev where kind = 1), 'revs', (select count(*) from ev where kind = 2),
    'tests', (select count(*) from ev where kind = 3), 'random', (select count(*) from ev where kind = 4),
    'exams', (select count(*) from ev where kind = 8),
    'nw', (select coalesce(sum(public.quran_n(nw)), 0) from ev where kind = 1),
    'ks', (select coalesce(sum(public.quran_n(ks)), 0) from ev where kind in (1, 2, 3, 7)),
    'pairs', (select count(*) from public.quran_pairs q where q.st = 'done' and q.day between d0 and d1),
    'pair_min', (select coalesce(sum(q.sec), 0) / 60 from public.quran_pairs q where q.st = 'done' and q.day between d0 and d1));
$$;
-- What the student has memorized as they recorded it: added by new, prior and external, taken by remove.
create or replace function public.quran_kept(p_u integer)
returns int4multirange language plpgsql stable security definer set search_path = public as $$
declare
  m int4multirange := '{}';
  e record;
begin
  for e in select kind, nw, rm from public.hifz_events where u = p_u and not deleted and (nw is not null or rm is not null) order by day, id loop
    if e.kind = 6 then m := m - coalesce(e.rm, '{}');
    elsif e.kind in (1, 5, 7) then m := m + coalesce(e.nw, '{}');
    end if;
  end loop;
  return m;
end;
$$;
create or replace function public.quran_pages(m int4multirange)
returns numeric language sql stable security definer set search_path = public as $$
  select round(coalesce(sum(coalesce((select w.upto from public.quran_ayah_weight w where w.g = upper(r)), 604000000)
                          - (select w.upto from public.quran_ayah_weight w where w.g = lower(r))), 0) / 1000000.0, 1)
    from unnest(m) r;
$$;
-- The answered questions of an exam: [shape, g, x, y, right, picked, …]. mtd (4): picked 1 = right.
create or replace function public.quran_rows(x jsonb)
returns table (shape smallint, g integer, x2 integer, ok boolean, idk boolean)
language sql immutable parallel safe set search_path = public as $$
  select (r->>0)::smallint, (r->>1)::int, (r->>2)::int,
         case when (r->>0)::int = 4 then (r->>5)::int = 1 else (r->>5)::int = (r->>4)::int end,
         (r->>5)::int < 0
    from jsonb_array_elements(coalesce(x->'q', '[]')) r
   where jsonb_typeof(r) = 'array' and jsonb_array_length(r) >= 6;
$$;
create or replace function public.quran_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = p_user), 'طالب علم');
$$;
revoke all on function public.quran_n(int4multirange), public.quran_span(jsonb), public.quran_act(integer, integer, text, integer),
  public.quran_ev(integer, integer, text), public.quran_kpi(integer, integer, text, integer), public.quran_kept(integer),
  public.quran_pages(int4multirange), public.quran_rows(jsonb), public.quran_name(uuid) from public, anon, authenticated;

-- ── The dashboard's card (staff viewers, like «استخدام المصحف» before it) ───
create or replace function public.admin_quran_summary()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today integer := (now() at time zone 'Asia/Riyadh')::date - date '1970-01-01';
begin
  if not public.is_staff_viewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  return (
    with all_u as (
      select user_id from public.quran_days union select user_id from public.mushaf_usage union select user_id from public.hifz_users
    ), a as (select * from public.quran_days d where d.day > v_today - 30)
    select jsonb_build_object(
      'total', (select count(*) from all_u),
      'mushaf', (select count(*) from public.mushaf_usage),
      'hifz', (select count(distinct user_id) from public.quran_days where f & 126 <> 0),
      'today', (select count(distinct user_id) from a where day = v_today),
      'd7', (select count(distinct user_id) from a where day > v_today - 7),
      'd30', (select count(distinct user_id) from a),
      'sessions', (select count(*) from public.hifz_events where not deleted and kind in (1, 2, 3, 4)),
      'exams', (select count(*) from public.hifz_events where not deleted and kind = 8),
      'mushaf_old', public.admin_mushaf_usage_stats()));
end;
$$;
revoke all on function public.admin_quran_summary() from public, anon;
grant execute on function public.admin_quran_summary() to authenticated;

-- ── نظرة عامة ──────────────────────────────────────────────────────────────
create or replace function public.admin_quran_overview(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
  n integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  n := sp.d1 - sp.d0 + 1;
  return (
    with a as (select * from public.quran_act(sp.d0, sp.d1, sp.who, sp.pf)),
    u as (select a.user_id, bit_or(a.f) f, count(*) filter (where a.f & 124 <> 0) hd from a group by a.user_id),
    m as (select * from public.quran_act(sp.d1 - 29, sp.d1, sp.who, sp.pf))
    select jsonb_build_object(
      'kpi', public.quran_kpi(sp.d0, sp.d1, sp.who, sp.pf),
      'prev', public.quran_kpi(sp.d0 - n, sp.d0 - 1, sp.who, sp.pf),
      'active', (select jsonb_build_object('dau', count(distinct user_id) filter (where day = sp.d1),
                   'wau', count(distinct user_id) filter (where day > sp.d1 - 7), 'mau', count(distinct user_id)) from m),
      'series', (select coalesce(jsonb_agg(jsonb_build_array(day, users, mushaf, hifz, done) order by day), '[]'::jsonb) from (
                   select day, count(*) users, count(*) filter (where f & 1 <> 0) mushaf, count(*) filter (where f & 126 <> 0) hifz,
                          count(*) filter (where f & 8 <> 0) done from a group by day) x),
      'funnel', (select jsonb_build_object('opened', count(*) filter (where f & 126 <> 0), 'started', count(*) filter (where f & 12 <> 0),
                   'done', count(*) filter (where f & 8 <> 0), 'back', count(*) filter (where f & 8 <> 0 and hd >= 2)) from u),
      'feat', (select jsonb_object_agg(k, jsonb_build_array(
                   (select count(*) from u where u.f & b <> 0), (select count(*) from a where a.f & b <> 0)))
                 from (values ('mushaf', 1), ('opened', 2), ('started', 4), ('done', 8), ('exam', 16), ('listen', 32), ('pair', 64)) v(k, b)),
      'recent', (select coalesce(jsonb_agg(r order by r->>'at' desc), '[]'::jsonb) from (
                   select jsonb_build_object('user', e.user_id, 'name', public.quran_name(e.user_id), 'kind', (public.hifz_kinds())[e.kind],
                          'day', e.day, 'dur', e.dur, 'at', e.at, 'n', public.quran_n(coalesce(e.nw, '{}') + coalesce(e.ks, '{}') + coalesce(e.pr, '{}'))) r
                     from public.quran_ev(greatest(sp.d0, sp.d1 - 30), sp.d1, sp.who) e where e.kind <> 6 order by e.at desc limit 12) x),
      'fresh', jsonb_build_object('now', now(), 'last', (select to_timestamp(max(edited_at) / 1000.0) from public.hifz_events)))
  );
end;
$$;

-- ── الطلاب: who, filtered by what they did ──────────────────────────────────
-- p: span + { seg, q, sort: last|days|sessions|name, page (0…), size (≤100) }
create or replace function public.admin_quran_students(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
  v_seg text := coalesce(p->>'seg', 'all');
  v_q   text := nullif(btrim(coalesce(p->>'q', '')), '');
  v_size integer := least(greatest(coalesce((p->>'size')::int, 25), 1), 100);
  v_page integer := greatest(coalesce((p->>'page')::int, 0), 0);
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  if v_q is not null and length(v_q) > 80 then v_q := left(v_q, 80); end if;
  return (
    with a as (select * from public.quran_act(sp.d0, sp.d1, 'reg', sp.pf)),
    u as (select a.user_id, bit_or(a.f) f, count(*) days, min(a.day) first_d, max(a.day) last_d from a group by a.user_id),
    gaps as (select d.user_id, max(d.day - d.prev) gap from (
               select q.user_id, q.day, lag(q.day) over (partition by q.user_id order by q.day) prev from public.quran_days q
                where q.user_id in (select user_id from u)) d where d.day between sp.d0 and sp.d1 group by d.user_id),
    ever as (select q.user_id, max(q.day) filter (where q.f & 126 <> 0) last_h from public.quran_days q group by q.user_id),
    plan as (select hu.user_id from public.hifz_docs dc join public.hifz_users hu on hu.u = dc.u where dc.kind in ('wird', 'cycle') and dc.body is not null group by hu.user_id),
    ev as (select user_id, count(*) filter (where kind in (1, 2, 3, 4)) sessions, count(*) filter (where kind = 8) exams,
                  sum(public.quran_n(nw)) filter (where kind = 1) nw from public.quran_ev(sp.d0, sp.d1, 'reg') group by user_id),
    base as (
      select u.*, coalesce(ev.sessions, 0) sessions, coalesce(ev.exams, 0) exams, coalesce(ev.nw, 0) nw, g.gap, ever.last_h
        from u left join ev using (user_id) left join gaps g using (user_id) left join ever using (user_id)
       where case v_seg
         when 'mushaf' then u.f & 1 <> 0
         when 'hifz' then u.f & 126 <> 0
         when 'opened' then u.f & 2 <> 0 and u.f & 124 = 0
         when 'started' then u.f & 4 <> 0 and u.f & 8 = 0
         when 'done' then u.f & 8 <> 0
         when 'exam' then u.f & 16 <> 0
         when 'listen' then u.f & 32 <> 0
         when 'pair' then u.f & 64 <> 0
         when 'back7' then g.gap >= 7
         when 'back30' then g.gap >= 30
         when 'stopped' then u.f & 126 <> 0 and ever.last_h <= sp.d1 - 30
         when 'plan' then u.user_id in (select user_id from plan)
         when 'noplan' then u.f & 126 <> 0 and u.user_id not in (select user_id from plan)
         else true end
    ),
    named as (
      select b.*, public.quran_name(b.user_id) nm, au.email from base b join auth.users au on au.id = b.user_id
       where v_q is null or public.quran_name(b.user_id) ilike '%' || v_q || '%' or au.email ilike '%' || v_q || '%'
    )
    select jsonb_build_object(
      'total', (select count(*) from named),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', user_id, 'name', nm, 'email', email, 'f', f, 'days', days,
                 'first', first_d, 'last', last_d, 'sessions', sessions, 'exams', exams, 'nw', nw)), '[]'::jsonb) from (
                 select * from named
                  order by case p->>'sort' when 'name' then nm end,
                           case p->>'sort' when 'days' then days when 'sessions' then sessions else last_d end desc nulls last, user_id
                  limit v_size offset v_page * v_size) x))
  );
end;
$$;

-- ── السجلات: sessions, exams and live recitations, one by one ───────────────
-- p: span + { kind: new|review|test|random|prior|remove|external|quiz|pair|session (the four), user, sura, juz, mode, page, size }
create or replace function public.admin_quran_records(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
  v_kind text := coalesce(p->>'kind', 'session');
  v_user uuid := nullif(p->>'user', '')::uuid;
  v_size integer := least(greatest(coalesce((p->>'size')::int, 25), 1), 100);
  v_page integer := greatest(coalesce((p->>'page')::int, 0), 0);
  v_in  int4range;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  select int4range(a, b) into v_in from public.quran_suras qs where qs.s = (p->>'sura')::int;
  if v_in is null then select int4range(a, b) into v_in from public.quran_juz qj where qj.j = (p->>'juz')::int; end if;
  if v_kind = 'pair' then
    return (
      with q as (
        select q.*, c.a ca, c.b cb from public.quran_pairs q join public.quran_companions c on c.id = q.companion
         where coalesce(q.day, (q.at at time zone 'Asia/Riyadh')::date - date '1970-01-01') between sp.d0 and sp.d1
           and (v_user is null or v_user in (c.a, c.b)) and (p->>'why' is null or q.why = p->>'why'))
      select jsonb_build_object('total', (select count(*) from q),
        'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'a', by_user, 'an', public.quran_name(by_user),
                   'b', case when by_user = ca then cb else ca end, 'bn', public.quran_name(case when by_user = ca then cb else ca end),
                   'st', st, 'at', at, 'due', due, 'day', day, 'sec', sec, 'why', why) order by at desc), '[]'::jsonb)
                 from (select * from q order by at desc limit v_size offset v_page * v_size) x)));
  end if;
  return (
    with e as (
      select * from public.quran_ev(sp.d0, sp.d1, 'reg') e
       where (v_user is null or e.user_id = v_user)
         and case v_kind when 'session' then e.kind in (1, 2, 3, 4) when 'memo' then e.kind = 1 else e.kind = array_position(public.hifz_kinds(), v_kind) end
         and (v_in is null or coalesce(e.nw, '{}') + coalesce(e.ks, '{}') + coalesce(e.pr, '{}') + coalesce(e.rm, '{}') && int4multirange(v_in)
              or (e.kind = 8 and exists (select 1 from public.quran_rows(e.exam) r where v_in @> r.g)))
         and (p->>'mode' is null or e.exam->>'m' = p->>'mode')
         and (p->>'timed' is null or (e.exam ? 'lim') = ((p->>'timed') = '1')))
    select jsonb_build_object('total', (select count(*) from e),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user', user_id, 'name', public.quran_name(user_id),
                 'kind', (public.hifz_kinds())[kind], 'day', day, 'dur', dur, 'self', self, 'rp', rp, 'n', n, 'at', at,
                 'nw', public.hifz_from_ranges(nw), 'ks', public.hifz_from_ranges(ks), 'pr', public.hifz_from_ranges(pr), 'rm', public.hifz_from_ranges(rm),
                 'exam', case when exam is not null then jsonb_build_object('m', exam->'m', 't', exam->'t', 'n', exam->'n', 'lim', exam->'lim', 'out', exam->'out',
                           'lv', exam->'lv', 'a', (select count(*) from public.quran_rows(exam)), 'ok', (select count(*) from public.quran_rows(exam) r where r.ok),
                           'idk', (select count(*) from public.quran_rows(exam) r where r.idk)) end) order by at desc), '[]'::jsonb)
               from (select * from e order by at desc limit v_size offset v_page * v_size) x)));
end;
$$;

-- ── الاستخدام: the memorization module in detail ───────────────────────────
create or replace function public.admin_quran_usage(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  return (
    with e as (select * from public.quran_ev(sp.d0, sp.d1, sp.who)),
    k as (select kind, count(*) n, count(distinct user_id) users, avg(dur) filter (where dur > 0) dur,
                 sum(public.quran_n(nw)) nw, sum(public.quran_n(ks)) ks, sum(public.quran_n(pr)) pr,
                 count(*) filter (where self = 3) s3, count(*) filter (where self = 2) s2, count(*) filter (where self = 1) s1
            from e group by kind),
    a as (select * from public.quran_act(sp.d0, sp.d1, sp.who, sp.pf)),
    ud as (select user_id, count(*) filter (where f & 12 <> 0) d from a group by user_id having count(*) filter (where f & 12 <> 0) > 0)
    select jsonb_build_object(
      'kinds', (select coalesce(jsonb_object_agg((public.hifz_kinds())[kind], jsonb_build_object('n', n, 'users', users, 'dur', round(dur),
                  'nw', nw, 'ks', ks, 'pr', pr, 'self', jsonb_build_array(s1, s2, s3))), '{}'::jsonb) from k),
      'series', (select coalesce(jsonb_agg(jsonb_build_array(day, memo, revs, tests, random, exams) order by day), '[]'::jsonb) from (
                  select day, count(*) filter (where kind = 1) memo, count(*) filter (where kind = 2) revs, count(*) filter (where kind = 3) tests,
                         count(*) filter (where kind = 4) random, count(*) filter (where kind = 8) exams from e group by day) x),
      'suras', (select coalesce(jsonb_agg(jsonb_build_array(s, nw, ks, users) order by s), '[]'::jsonb) from (
                 select q.s, coalesce(sum(public.quran_n(e.nw * int4multirange(int4range(q.a, q.b)))) filter (where e.kind = 1), 0) nw,
                        coalesce(sum(public.quran_n(e.ks * int4multirange(int4range(q.a, q.b)))), 0) ks, count(distinct e.user_id) users
                   from public.quran_suras q join e on e.kind in (1, 2, 3, 7) and (coalesce(e.nw, '{}') + coalesce(e.ks, '{}')) && int4multirange(int4range(q.a, q.b))
                  group by q.s) y),
      'juz', (select coalesce(jsonb_agg(jsonb_build_array(j.j, (select count(distinct e.user_id) from e where e.kind in (1, 2, 3, 7) and (coalesce(e.nw, '{}') + coalesce(e.ks, '{}')) && int4multirange(int4range(j.a, j.b))),
                 (select count(*) from e where e.kind in (1, 2, 3, 7) and (coalesce(e.nw, '{}') + coalesce(e.ks, '{}')) && int4multirange(int4range(j.a, j.b)))) order by j.j), '[]'::jsonb) from public.quran_juz j),
      'consistency', (select jsonb_build_object('users', count(*), 'd1', count(*) filter (where d = 1), 'd2_6', count(*) filter (where d between 2 and 6),
                        'd7', count(*) filter (where d >= 7), 'avg', round(avg(d), 1)) from ud),
      'plans', (select jsonb_build_object(
                  'wird', count(distinct dc.u) filter (where dc.kind = 'wird' and dc.body is not null),
                  'cycle', count(distinct dc.u) filter (where dc.kind = 'cycle' and dc.body is not null),
                  'goal', count(distinct dc.u) filter (where dc.kind = 'goal' and dc.body is not null),
                  'units', (select jsonb_object_agg(un, c) from (select coalesce(d2.body->'nw'->>'unit', '?') un, count(*) c from public.hifz_docs d2 where d2.kind = 'wird' and d2.body is not null group by 1) w),
                  'active', (select count(distinct dc2.u) from public.hifz_docs dc2 join public.hifz_users hu2 on hu2.u = dc2.u
                              where dc2.kind in ('wird', 'cycle') and dc2.body is not null
                                and exists (select 1 from public.quran_days q where q.user_id = hu2.user_id and q.day > sp.d1 - 14 and q.f & 124 <> 0)))
                 from public.hifz_docs dc where sp.who <> 'guest'),
      'wards', (select jsonb_build_object('n', count(*), 'done', count(*) filter (where st = 2), 'begun', count(*) filter (where st = 1))
                 from public.hifz_wards w where w.day between sp.d0 and sp.d1))
  );
end;
$$;

-- ── الاختبارات ──────────────────────────────────────────────────────────────
create or replace function public.admin_quran_exams(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  return (
    with x as (
      select e.*, e.exam->>'m' m, (e.exam->>'n')::int qn, jsonb_array_length(coalesce(e.exam->'q', '[]')) qa,
             e.exam ? 'lim' timed, coalesce((e.exam->>'out')::boolean, false) out_
        from public.quran_ev(sp.d0, sp.d1, sp.who) e
       where e.kind = 8 and e.exam is not null and (p->>'mode' is null or e.exam->>'m' = p->>'mode')),
    r as (select x.id, x.user_id, x.m, x.day, q.* from x cross join lateral public.quran_rows(x.exam) q),
    mk as (select x.id, x.m, x.timed, x.dur, x.day, count(r.*) a, count(*) filter (where r.ok) ok, count(*) filter (where r.idk) idk,
                  greatest(x.qn - x.qa, 0) none, x.qa >= x.qn complete, x.out_ out_
             from x left join r on r.id = x.id group by x.id, x.m, x.timed, x.dur, x.day, x.qn, x.qa, x.out_)
    select jsonb_build_object(
      'kpi', (select jsonb_build_object('n', count(*), 'users', (select count(distinct user_id) from x), 'complete', count(*) filter (where complete),
                'partial', count(*) filter (where not complete and not out_), 'out', count(*) filter (where out_),
                'timed', count(*) filter (where timed), 'untimed', count(*) filter (where not timed),
                'dur', round(avg(dur)), 'dur_timed', round(avg(dur) filter (where timed)), 'dur_untimed', round(avg(dur) filter (where not timed)),
                'answered', sum(a), 'ok', sum(ok), 'idk', sum(idk), 'bad', sum(a - ok - idk), 'none', sum(none),
                'avg', round(avg(ok::numeric / nullif(a, 0)) * 100, 1)) from mk),
      'modes', (select coalesce(jsonb_object_agg(m, jsonb_build_object('n', n, 'avg', avg_)), '{}'::jsonb) from (
                 select m, count(*) n, round(avg(ok::numeric / nullif(a, 0)) * 100, 1) avg_ from mk group by m) y),
      'shapes', (select coalesce(jsonb_object_agg(shape, jsonb_build_array(n, ok, idk)), '{}'::jsonb) from (
                 select shape, count(*) n, count(*) filter (where ok) ok, count(*) filter (where idk) idk from r group by shape) y),
      'series', (select coalesce(jsonb_agg(jsonb_build_array(day, n, avg_) order by day), '[]'::jsonb) from (
                 select day, count(*) n, round(avg(ok::numeric / nullif(a, 0)) * 100, 1) avg_ from mk group by day) y),
      'worst', (select coalesce(jsonb_agg(jsonb_build_array(shape, g, x2, n, bad) order by bad desc, n desc), '[]'::jsonb) from (
                 select shape, g, x2, count(*) n, count(*) filter (where not ok) bad from r group by shape, g, x2
                 having count(*) filter (where not ok) > 0 order by bad desc, n desc limit 15) y),
      'similar', (select coalesce(jsonb_agg(jsonb_build_array(a1, b1, n, bad) order by bad desc, n desc), '[]'::jsonb) from (
                 select least(g, x2) a1, greatest(g, x2) b1, count(*) n, count(*) filter (where not ok) bad from r where shape in (2, 3, 4)
                  group by 1, 2 order by bad desc, n desc limit 15) y),
      'suras', (select coalesce(jsonb_agg(jsonb_build_array(s, n, ok) order by s), '[]'::jsonb) from (
                 select q.s, count(*) n, count(*) filter (where r.ok) ok from r join public.quran_suras q on r.g >= q.a and r.g < q.b group by q.s) y),
      'juz', (select coalesce(jsonb_agg(jsonb_build_array(j, n, ok) order by j), '[]'::jsonb) from (
                 select j.j, count(*) n, count(*) filter (where r.ok) ok from r join public.quran_juz j on r.g >= j.a and r.g < j.b group by j.j) y),
      'levels', (select coalesce(jsonb_object_agg(lv, jsonb_build_array(n, avg_)), '{}'::jsonb) from (
                 select x.exam->>'lv' lv, count(*) n, round(avg(mk.ok::numeric / nullif(mk.a, 0)) * 100, 1) avg_ from x join mk using (id)
                  where x.exam ? 'lv' group by 1) y),
      'ready', (select coalesce(jsonb_object_agg(t, jsonb_build_array(n, avg_)), '{}'::jsonb) from (
                 select x.exam->>'t' t, count(*) n, round(avg(mk.ok::numeric / nullif(mk.a, 0)) * 100, 1) avg_ from x join mk using (id)
                  where x.m = 'ready' group by 1) y),
      'retry', (select jsonb_build_object('n', count(*), 'avg', round(avg(ok::numeric / nullif(a, 0)) * 100, 1)) from mk where m = 'redo'))
  );
end;
$$;

-- ── رفقاء القرآن والتسميع المباشر ──────────────────────────────────────────
create or replace function public.admin_quran_social(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
  t0 timestamptz;
  t1 timestamptz;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  t0 := (date '1970-01-01' + sp.d0)::timestamp at time zone 'Asia/Riyadh';
  t1 := (date '1970-01-01' + sp.d1 + 1)::timestamp at time zone 'Asia/Riyadh';
  return (
    with q as (select * from public.quran_pairs q where q.at >= t0 and q.at < t1)
    select jsonb_build_object(
      'companions', (select jsonb_build_object('on', count(*) filter (where st = 'on'), 'ended', count(*) filter (where st = 'end'),
                      'asked', count(*) filter (where asked_at >= t0 and asked_at < t1),
                      'accepted', count(*) filter (where asked_at >= t0 and asked_at < t1 and on_at is not null),
                      'declined', count(*) filter (where asked_at >= t0 and asked_at < t1 and st = 'no'),
                      'waiting', count(*) filter (where st = 'ask')) from public.quran_companions),
      'goals', (select jsonb_build_object('on', count(*) filter (where st = 'on'), 'asked', count(*) filter (where asked_at >= t0 and asked_at < t1),
                  'done', (select count(*) from public.quran_companion_items i where i.kind = 'goal' and i.at >= t0 and i.at < t1),
                  'kinds', (select jsonb_object_agg(v, c) from (select v, count(*) c from public.quran_shared_goals where st = 'on' group by v) y))
                 from public.quran_shared_goals),
      'pairs', (select jsonb_build_object('asked', count(*), 'now', count(*) filter (where due is null), 'timed', count(*) filter (where due is not null),
                  'done', count(*) filter (where st = 'done'), 'met', count(*) filter (where st = 'done' and sec > 0),
                  'declined', count(*) filter (where st = 'no'), 'avg_sec', round(avg(sec) filter (where st = 'done' and sec > 0)),
                  'max_sec', max(sec), 'why', (select jsonb_object_agg(coalesce(why, '?'), c) from (select why, count(*) c from q where st = 'done' group by why) y)) from q),
      'series', (select coalesce(jsonb_agg(jsonb_build_array(d, n, met) order by d), '[]'::jsonb) from (
                  select (at at time zone 'Asia/Riyadh')::date - date '1970-01-01' d, count(*) n, count(*) filter (where st = 'done' and sec > 0) met from q group by 1) y))
  );
end;
$$;

-- ── القرّاء ──────────────────────────────────────────────────────────────────
create or replace function public.admin_quran_reciters(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  return jsonb_build_object(
    'set', (select coalesce(jsonb_agg(to_jsonb(r) - 'by_user'), '[]'::jsonb) from public.quran_reciters r),
    'default', (select nullif(value, '') from public.app_config where key = 'quran_default_reciter'),
    'use', (select coalesce(jsonb_object_agg(reciter, jsonb_build_object('users', users, 'sec', sec, 'dl', dl, 'kb', kb, 'err', err)), '{}'::jsonb) from (
              select reciter, count(distinct user_id) users, sum(sec) sec, sum(dl) dl, sum(kb) kb, sum(err) err
                from public.quran_audio_days where day between sp.d0 and sp.d1 group by reciter) y),
    'series', (select coalesce(jsonb_agg(jsonb_build_array(day, users, sec, kb) order by day), '[]'::jsonb) from (
              select day, count(distinct user_id) users, sum(sec) sec, sum(kb) kb from public.quran_audio_days where day between sp.d0 and sp.d1 group by day) y),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'op', l.op, 'x', l.x, 'who', public.quran_name(l.who)) order by l.at desc), '[]'::jsonb)
              from (select * from public.quran_admin_log l where l.op like 'reciter%' order by at desc limit 20) l));
end;
$$;
-- p: { id, enabled: true|false|null, name, sort, checked, default: true }
create or replace function public.admin_quran_reciter_set(p jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_id text := p->>'id';
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if v_id is null or v_id !~ '^[a-z0-9-]{2,32}$' then raise exception 'reciter: bad id'; end if;
  -- Not offered before its files were checked complete, for the version the catalog lists.
  if (p->>'enabled')::boolean is true and nullif(p->>'checked', '') is null then raise exception 'reciter: not checked'; end if;
  insert into public.quran_reciters as r (id, enabled, name, sort, checked, by_user, at)
  values (v_id, (p->>'enabled')::boolean, nullif(btrim(p->>'name'), ''), (p->>'sort')::smallint, nullif(p->>'checked', ''), auth.uid(), now())
  on conflict (id) do update set enabled = excluded.enabled, name = excluded.name, sort = excluded.sort,
    checked = coalesce(excluded.checked, r.checked), by_user = excluded.by_user, at = now();
  if (p->>'default')::boolean is true then
    if (select enabled from public.quran_reciters where id = v_id) is false then raise exception 'reciter: withdrawn'; end if;
    update public.app_config set value = v_id, updated_at = now() where key = 'quran_default_reciter';
  end if;
  insert into public.quran_admin_log (who, op, x) values (auth.uid(), 'reciter', p - 'op');
  delete from public.quran_admin_log where at < now() - interval '1 year';
end;
$$;

-- ── Ready-made exams and similar ayat ───────────────────────────────────────
create or replace function public.admin_quran_content()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  return jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'key', key, 'off', off, 'review', review, 'note', note, 'at', at,
                'who', public.quran_name(by_user))), '[]'::jsonb) from public.quran_content),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'op', l.op, 'x', l.x, 'who', public.quran_name(l.who)) order by l.at desc), '[]'::jsonb)
              from (select * from public.quran_admin_log l where l.op = 'content' order by at desc limit 30) l));
end;
$$;
-- p: { kind: exam|similar, key, off, review: new|ok|fix, note }
create or replace function public.admin_quran_content_set(p jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  insert into public.quran_content as c (kind, key, off, review, note, by_user, at)
  values (p->>'kind', p->>'key', coalesce((p->>'off')::boolean, false), coalesce(p->>'review', 'new'), nullif(btrim(p->>'note'), ''), auth.uid(), now())
  on conflict (kind, key) do update set off = excluded.off, review = excluded.review, note = excluded.note, by_user = excluded.by_user, at = now();
  insert into public.quran_admin_log (who, op, x) values (auth.uid(), 'content', p);
end;
$$;

-- ── التشغيل ─────────────────────────────────────────────────────────────────
create or replace function public.admin_quran_ops(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  return jsonb_build_object(
    'db', pg_database_size(current_database()),
    'tables', (select jsonb_object_agg(c.relname, jsonb_build_array(pg_total_relation_size(c.oid), c.reltuples::bigint))
                 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relkind = 'r' and (c.relname like 'hifz%' or c.relname like 'quran%' or c.relname = 'mushaf_usage')),
    'growth', (select jsonb_build_object('events', count(*) filter (where edited_at > (extract(epoch from now()) - 7 * 86400) * 1000))
                 from public.hifz_events),
    'sync', (select coalesce(jsonb_agg(jsonb_build_array(day, ok, fail, ms) order by day), '[]'::jsonb) from (
               select day, sum(s_ok) ok, sum(s_fail) fail, round(sum(s_ms)::numeric / nullif(sum(s_ok), 0)) ms
                 from public.quran_days where day between sp.d0 and sp.d1 and (s_ok > 0 or s_fail > 0) group by day) y),
    'sync_users', (select jsonb_build_object('with_fail', count(distinct user_id) filter (where s_fail > 0 and s_ok = 0))
                     from public.quran_days where day > sp.d1 - 3),
    'audio', (select jsonb_build_object('kb', sum(kb), 'dl', sum(dl), 'err', sum(err), 'sec', sum(sec)) from public.quran_audio_days where day between sp.d0 and sp.d1),
    'last', (select to_timestamp(max(edited_at) / 1000.0) from public.hifz_events),
    'now', now());
end;
$$;

-- ── One student ─────────────────────────────────────────────────────────────
create or replace function public.admin_quran_student(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u integer;
  v_kept int4multirange;
  v_today integer := (now() at time zone 'Asia/Riyadh')::date - date '1970-01-01';
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select u into v_u from public.hifz_users where user_id = p_user;
  v_kept := case when v_u is null then '{}'::int4multirange else public.quran_kept(v_u) end;
  return (
    with d as (select * from public.quran_days where user_id = p_user),
    e as (select x.id, x.day::int as day, x.kind, x.dur, x.self, x.nw, x.ks, x.pr, x.x->'exam' exam, (x.x->>'n')::int as n, x.edited_at as at
            from public.hifz_events x where x.u = v_u and not x.deleted),
    xm as (select e.*, (select count(*) from public.quran_rows(e.exam)) a, (select count(*) from public.quran_rows(e.exam) r where r.ok) ok,
                  (select count(*) from public.quran_rows(e.exam) r where r.idk) idk from e where e.kind = 8 and e.exam is not null)
    select jsonb_build_object(
      'first', least((select min(day) from d), (select min(day) from e)),
      'last', greatest((select max(day) from d), (select max(day) from e)),
      'days', (select count(*) from d), 'days30', (select count(*) from d where day > v_today - 30),
      'lastBy', (select jsonb_object_agg(k, (select max(day) from d where d.f & b <> 0))
                   from (values ('mushaf', 1), ('opened', 2), ('started', 4), ('done', 8), ('exam', 16), ('listen', 32), ('pair', 64)) v(k, b)),
      'mushaf', (select jsonb_build_object('first', first_opened_at, 'last', last_opened_at) from public.mushaf_usage where user_id = p_user),
      'readDays', (select coalesce(sum(bit_count((body #>> '{}')::bigint::bit(64))), 0) from public.hifz_docs where u = v_u and kind = 'read' and jsonb_typeof(body) = 'number'),
      'activity', (select coalesce(jsonb_agg(jsonb_build_array(day, f) order by day), '[]'::jsonb) from d where day > v_today - 182),
      'kept', jsonb_build_object('ayat', public.quran_n(v_kept), 'pages', public.quran_pages(v_kept),
                'suras', (select count(*) from public.quran_suras q where v_kept @> int4range(q.a, q.b)),
                'juz', (select count(*) from public.quran_juz j where v_kept @> int4range(j.a, j.b)),
                'map', (select jsonb_agg(public.quran_n(v_kept * int4multirange(int4range(q.a, q.b))) order by q.s) from public.quran_suras q)),
      'weeks', (select coalesce(jsonb_agg(jsonb_build_array(w, n, nw, ks) order by w), '[]'::jsonb) from (
                  select (day + 4) / 7 w, count(*) filter (where kind in (1, 2, 3, 4)) n, sum(public.quran_n(nw)) filter (where kind = 1) nw,
                         sum(public.quran_n(ks)) filter (where kind in (1, 2, 3, 7)) ks from e where day > v_today - 182 group by 1) y),
      'counts', (select coalesce(jsonb_object_agg((public.hifz_kinds())[kind], jsonb_build_array(n, dur)), '{}'::jsonb) from (
                  select kind, count(*) n, round(avg(dur) filter (where dur > 0)) dur from e group by kind) y),
      'plan', (select jsonb_build_object(
                  'wird', (select body - 'posFrom' from public.hifz_docs where u = v_u and kind = 'wird' and body is not null limit 1),
                  'cycles', (select coalesce(jsonb_agg(jsonb_build_object('name', body->'name', 'unit', body->'unit', 'mode', body->'mode', 'amt', body->'amt',
                               'days', body->'days', 'paused', coalesce(jsonb_array_length(body->'off'), 0) > 0
                                 and (body->'off'->-1->>1) is null)), '[]'::jsonb) from public.hifz_docs where u = v_u and kind = 'cycle' and body is not null),
                  'goals', (select count(*) from public.hifz_docs where u = v_u and kind = 'goal' and body is not null),
                  'ward', (select jsonb_build_object('day', day, 'st', st) from public.hifz_wards where user_id = p_user))),
      'exams', jsonb_build_object(
                  'n', (select count(*) from xm), 'avg', (select round(avg(ok::numeric / nullif(a, 0)) * 100, 1) from xm),
                  'dur', (select round(avg(dur)) from xm),
                  'recent', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'day', day, 'm', exam->'m', 't', exam->'t', 'n', exam->'n', 'a', a, 'ok', ok, 'idk', idk,
                               'dur', dur, 'lim', exam->'lim', 'out', exam->'out') order by at desc), '[]'::jsonb) from (select * from xm order by at desc limit 15) y),
                  'shapes', (select coalesce(jsonb_object_agg(shape, jsonb_build_array(n, ok)), '{}'::jsonb) from (
                               select r.shape, count(*) n, count(*) filter (where r.ok) ok from xm cross join lateral public.quran_rows(xm.exam) r group by r.shape) y),
                  'months', (select coalesce(jsonb_agg(jsonb_build_array(mo, n, avg_) order by mo), '[]'::jsonb) from (
                               select to_char(date '1970-01-01' + day, 'YYYY-MM') mo, count(*) n, round(avg(ok::numeric / nullif(a, 0)) * 100, 1) avg_ from xm group by 1) y)),
      'recite', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', (public.hifz_kinds())[kind], 'day', day, 'dur', dur, 'self', self, 'n', n,
                   'ks', public.hifz_from_ranges(ks), 'pr', public.hifz_from_ranges(pr)) order by at desc), '[]'::jsonb)
                   from (select * from e where kind in (3, 4) order by at desc limit 20) y),
      'pairs', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'mate', public.quran_name(case when c.a = p_user then c.b else c.a end),
                   'st', q.st, 'at', q.at, 'day', q.day, 'sec', q.sec, 'why', q.why, 'mine', q.by_user = p_user) order by q.at desc), '[]'::jsonb)
                   from (select q.* from public.quran_pairs q join public.quran_companions c on c.id = q.companion where p_user in (c.a, c.b) order by q.at desc limit 20) q
                   join public.quran_companions c on c.id = q.companion),
      'companion', (select jsonb_build_object('st', c.st, 'since', c.on_at, 'mate', public.quran_name(case when c.a = p_user then c.b else c.a end))
                   from public.quran_companions c where p_user in (c.a, c.b) and c.st in ('ask', 'on') order by c.asked_at desc limit 1),
      'audio', (select coalesce(jsonb_object_agg(reciter, jsonb_build_array(sec, dl)), '{}'::jsonb) from (
                   select reciter, sum(sec) sec, sum(dl) dl from public.quran_audio_days where user_id = p_user group by reciter) y))
  );
end;
$$;

revoke all on function public.admin_quran_overview(jsonb), public.admin_quran_students(jsonb), public.admin_quran_records(jsonb),
  public.admin_quran_usage(jsonb), public.admin_quran_exams(jsonb), public.admin_quran_social(jsonb), public.admin_quran_reciters(jsonb),
  public.admin_quran_reciter_set(jsonb), public.admin_quran_content(), public.admin_quran_content_set(jsonb), public.admin_quran_ops(jsonb),
  public.admin_quran_student(uuid) from public, anon;
grant execute on function public.admin_quran_overview(jsonb), public.admin_quran_students(jsonb), public.admin_quran_records(jsonb),
  public.admin_quran_usage(jsonb), public.admin_quran_exams(jsonb), public.admin_quran_social(jsonb), public.admin_quran_reciters(jsonb),
  public.admin_quran_reciter_set(jsonb), public.admin_quran_content(), public.admin_quran_content_set(jsonb), public.admin_quran_ops(jsonb),
  public.admin_quran_student(uuid) to authenticated;
