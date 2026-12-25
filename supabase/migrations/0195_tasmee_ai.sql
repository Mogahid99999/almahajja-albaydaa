-- =============================================================================
-- 0195_tasmee_ai.sql
-- المَحجّة البَيْضَاء — «التسميع الذكي» controlled and measured from the dashboard.
--
--   tasmee_config     the feature's settings. Every save is a NEW row: the last one is in
--                     force, the others are the history (who, when, what), and going back is
--                     saving an old one again. Nothing is ever overwritten.
--   tasmee_open()     what a phone gets: the settings, and whether the feature is on for it
--                     (the switch, and the share of students it is offered to).
--   tasmee_days       USAGE, for everyone who uses the feature, like the other Quran figures:
--                     one row per account per day, numbers only.
--   tasmee_touch(p)   the only way in. The same batch twice is counted once.
--   tasmee_reports    IMPROVEMENT, only from who agreed to it (or pressed «send» on one
--                     complaint): what the app heard, written; where it stopped; the phone's
--                     model. NO account, no name, no sound: a random number of the install.
--   tasmee_report(p)  the only way in, while «collect» is on.
--   admin_tasmee_*    admins only.
--
-- Classes: tasmee_config, tasmee_days, tasmee_reports = kept (owner 2026-12-25: nothing is
--   deleted). Rows of tasmee_days go with the account. tasmee_touch_last = operational, one
--   row per account, replaced.
-- Size (estimated, to be measured on staging): a day's row ≈ 100 bytes with its index; a take
--   ≈ 3–5 KB as stored; a complaint about the same. 1,000 shared takes a day ≈ 4 MB a day.
--
-- The feature starts OFF: a store build shows nothing until an admin turns it on.
-- Append-only, idempotent. Rollback: supabase/rollbacks/0195_tasmee_ai.down.sql.
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

create table if not exists public.tasmee_config (
  id  bigint generated always as identity primary key,
  at  timestamptz not null default now(),
  who uuid references auth.users(id) on delete set null,
  x   jsonb not null check (jsonb_typeof(x) = 'object' and octet_length(x::text) <= 40000)
);
create table if not exists public.tasmee_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     integer  not null,             -- the phone's own day, days since 1970-01-01
  takes   smallint not null default 0,
  ayat    integer  not null default 0,
  words   integer  not null default 0,
  sec     integer  not null default 0,
  stops   integer  not null default 0,   -- words the app stopped at
  fails   smallint not null default 0,   -- listening could not start, or broke off
  sent    smallint not null default 0,   -- improvement reports taken from this account today (a limit, not a link)
  primary key (user_id, day)
);
create index if not exists tasmee_days_day on public.tasmee_days (day);
create table if not exists public.tasmee_touch_last (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id      uuid not null
);
create table if not exists public.tasmee_reports (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  cid    uuid     not null unique,       -- made on the phone: sent twice, kept once
  inst   uuid     not null,              -- a random number of the install, not the account
  kind   smallint not null check (kind in (1, 2, 3)),  -- 1 a take · 2 a complaint · 3 listening refused or failed
  day    integer  not null,
  model  text     check (length(model) <= 60),
  os     smallint,
  ram    integer,                        -- MB
  app    text     check (length(app) <= 40),
  cfg    bigint,                         -- the settings in force on the phone
  late   integer,                        -- how far behind the microphone the engine ran, ms (median)
  a      smallint, b smallint,           -- the passage, global ayat
  ayat   smallint not null default 0,
  words  smallint not null default 0,
  stops  smallint not null default 0,
  why    text     check (why in ('right', 'missed', 'other')),   -- complaints
  g      smallint, w smallint,           -- the word complained of
  word   text     check (length(word) <= 60),
  state  text     not null default 'new' check (state in ('new', 'app', 'reader', 'fixed')),
  note   text     check (length(note) <= 500),
  by_user uuid references auth.users(id) on delete set null,
  x      jsonb    not null default '{}'::jsonb check (octet_length(x::text) <= 120000)
);
create index if not exists tasmee_reports_day on public.tasmee_reports (day, kind);
create index if not exists tasmee_reports_open on public.tasmee_reports (id desc) where kind = 2;

alter table public.tasmee_config     enable row level security;
alter table public.tasmee_days       enable row level security;
alter table public.tasmee_touch_last enable row level security;
alter table public.tasmee_reports    enable row level security;
revoke all on public.tasmee_config, public.tasmee_days, public.tasmee_touch_last, public.tasmee_reports from public, anon, authenticated;

insert into public.tasmee_config (x)
select '{"on": false, "pct": 100, "ask": true, "collect": true, "lenient": 0, "letters": true, "madd": true, "skip": [], "models": [], "ram": 0, "app": "", "texts": {}}'::jsonb
 where not exists (select 1 from public.tasmee_config);

-- ── The phones ──────────────────────────────────────────────────────────────
create or replace function public.tasmee_open()
returns jsonb language sql stable security definer set search_path = public as $$
  select (c.x - 'pct') || jsonb_build_object('id', c.id,
           'on', auth.uid() is not null and coalesce((c.x->>'on')::boolean, false)
                 and (public.is_admin() or (abs(hashtext('tasmee' || auth.uid()::text)::bigint) % 100) < coalesce((c.x->>'pct')::int, 0)))
    from public.tasmee_config c order by c.id desc limit 1;
$$;
revoke all on function public.tasmee_open() from public, anon;
grant execute on function public.tasmee_open() to authenticated;

create or replace function public.tasmee_int(v jsonb, hi integer)
returns integer language sql immutable parallel safe set search_path = public as $$
  select case when jsonb_typeof(v) = 'number' then least(greatest(round((v #>> '{}')::numeric), 0), hi)::int else 0 end;
$$;
revoke all on function public.tasmee_int(jsonb, integer) from public, anon, authenticated;

-- p: { id, d: [[day, takes, ayat, words, sec, stops, fails]] }
create or replace function public.tasmee_touch(p jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_today integer := (now() at time zone 'Asia/Riyadh')::date - date '1970-01-01';
  v_id    uuid := nullif(p->>'id', '')::uuid;
  r       jsonb;
begin
  if v_me is null or v_id is null or jsonb_typeof(p->'d') is distinct from 'array' then return; end if;
  if jsonb_array_length(p->'d') > 20 then raise exception 'tasmee_touch: too much'; end if;
  -- One batch of an account at a time: two sendings of the same one cannot both be counted.
  perform pg_advisory_xact_lock(hashtextextended('tasmee_touch' || v_me::text, 0));
  if exists (select 1 from public.tasmee_touch_last t where t.user_id = v_me and t.id = v_id) then return; end if;
  insert into public.tasmee_touch_last as t (user_id, id) values (v_me, v_id) on conflict (user_id) do update set id = excluded.id;
  for r in select * from jsonb_array_elements(p->'d') loop
    continue when public.tasmee_int(r->0, 1000000) not between v_today - 30 and v_today + 1;
    insert into public.tasmee_days as d (user_id, day, takes, ayat, words, sec, stops, fails)
    values (v_me, (r->>0)::int, public.tasmee_int(r->1, 500), public.tasmee_int(r->2, 10000), public.tasmee_int(r->3, 100000),
            public.tasmee_int(r->4, 86400), public.tasmee_int(r->5, 10000), public.tasmee_int(r->6, 500))
    on conflict (user_id, day) do update
      set takes = least(d.takes + excluded.takes, 2000), ayat = least(d.ayat + excluded.ayat, 100000), words = least(d.words + excluded.words, 1000000),
          sec = least(d.sec + excluded.sec, 86400), stops = least(d.stops + excluded.stops, 100000), fails = least(d.fails + excluded.fails, 2000);
  end loop;
end;
$$;
revoke all on function public.tasmee_touch(jsonb) from public, anon;
grant execute on function public.tasmee_touch(jsonb) to authenticated;

-- One report. true: taken (or had already). false: not wanted now — the phone forgets it.
create or replace function public.tasmee_report(p jsonb)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_today integer := (now() at time zone 'Asia/Riyadh')::date - date '1970-01-01';
  v_sent  integer;
begin
  if v_me is null or jsonb_typeof(p) is distinct from 'object' then return false; end if;
  if not coalesce((select (c.x->>'collect')::boolean from public.tasmee_config c order by c.id desc limit 1), false) then return false; end if;
  if public.tasmee_int(p->'kind', 9) not between 1 and 3 or octet_length((p->'x')::text) > 120000
     or public.tasmee_int(p->'day', 1000000) not between v_today - 60 and v_today + 1 then return false; end if;
  if exists (select 1 from public.tasmee_reports r where r.cid = (p->>'cid')::uuid) then return true; end if;
  -- So many a day from one account and no more. The report itself does not say whose it is.
  insert into public.tasmee_days as d (user_id, day, sent) values (v_me, v_today, 1)
  on conflict (user_id, day) do update set sent = least(d.sent + 1, 1000) returning d.sent into v_sent;
  if v_sent > 200 then return false; end if;
  insert into public.tasmee_reports (cid, inst, kind, day, model, os, ram, app, cfg, late, a, b, ayat, words, stops, why, g, w, word, x)
  values ((p->>'cid')::uuid, (p->>'inst')::uuid, (p->>'kind')::smallint, (p->>'day')::int, left(p->>'model', 60), public.tasmee_int(p->'os', 1000), public.tasmee_int(p->'ram', 1000000),
          left(p->>'app', 40), public.tasmee_int(p->'cfg', 2000000000), case when p ? 'late' then public.tasmee_int(p->'late', 600000) end,
          public.tasmee_int(p->'a', 6235), public.tasmee_int(p->'b', 6235), public.tasmee_int(p->'ayat', 6236), public.tasmee_int(p->'words', 30000), public.tasmee_int(p->'stops', 30000),
          case when p->>'why' in ('right', 'missed', 'other') then p->>'why' end,
          case when p ? 'g' then public.tasmee_int(p->'g', 6235) end, case when p ? 'w' then public.tasmee_int(p->'w', 200) end,
          left(p->>'word', 60), case when jsonb_typeof(p->'x') = 'object' then p->'x' else '{}'::jsonb end)
  on conflict (cid) do nothing;
  return true;
end;
$$;
revoke all on function public.tasmee_report(jsonb) from public, anon;
grant execute on function public.tasmee_report(jsonb) to authenticated;

-- ── The settings, by an admin ───────────────────────────────────────────────
-- What is not one of the settings is dropped, and a value out of its bounds is refused.
create or replace function public.tasmee_config_ok(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  k text;
  v jsonb;
  o jsonb := '{}'::jsonb;
begin
  foreach k in array array['on', 'ask', 'collect', 'letters', 'madd'] loop
    if jsonb_typeof(p->k) is distinct from 'boolean' then raise exception 'قيمة غير صحيحة: %', k using errcode = '22023'; end if;
    o := o || jsonb_build_object(k, p->k);
  end loop;
  if jsonb_typeof(p->'pct') is distinct from 'number' or (p->>'pct')::numeric not between 0 and 100 then raise exception 'النسبة من ٠ إلى ١٠٠' using errcode = '22023'; end if;
  if jsonb_typeof(p->'lenient') is distinct from 'number' or (p->>'lenient')::numeric not in (0, 1, 2) then raise exception 'قيمة غير صحيحة: lenient' using errcode = '22023'; end if;
  if jsonb_typeof(p->'ram') is distinct from 'number' or (p->>'ram')::numeric not between 0 and 16000 then raise exception 'قيمة غير صحيحة: ram' using errcode = '22023'; end if;
  if coalesce(p->>'app', '') !~ '^(\d{1,3}(\.\d{1,3}){0,2})?$' then raise exception 'رقم الإصدار غير صحيح' using errcode = '22023'; end if;
  o := o || jsonb_build_object('pct', round((p->>'pct')::numeric), 'lenient', p->'lenient', 'ram', round((p->>'ram')::numeric), 'app', coalesce(p->>'app', ''));
  if jsonb_typeof(p->'skip') is distinct from 'array' or jsonb_array_length(p->'skip') > 1000 then raise exception 'قائمة الكلمات غير صحيحة' using errcode = '22023'; end if;
  for v in select * from jsonb_array_elements(p->'skip') loop
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 2 or jsonb_typeof(v->0) <> 'number' or jsonb_typeof(v->1) <> 'number'
       or (v->>0)::numeric not between 0 and 6235 or (v->>1)::numeric not between 0 and 200 then raise exception 'قائمة الكلمات غير صحيحة' using errcode = '22023'; end if;
  end loop;
  if jsonb_typeof(p->'models') is distinct from 'array' or jsonb_array_length(p->'models') > 200
     or exists (select 1 from jsonb_array_elements(p->'models') m where jsonb_typeof(m) <> 'string' or length(m #>> '{}') not between 1 and 60) then raise exception 'قائمة الجوالات غير صحيحة' using errcode = '22023'; end if;
  if jsonb_typeof(p->'texts') is distinct from 'object'
     or exists (select 1 from jsonb_each(p->'texts') t where t.key not in ('title', 'body', 'thanks', 'ready', 'stop') or jsonb_typeof(t.value) <> 'string' or length(t.value #>> '{}') > 400) then raise exception 'النص أطول من ٤٠٠ حرف' using errcode = '22023'; end if;
  return o || jsonb_build_object('skip', p->'skip', 'models', p->'models', 'texts', p->'texts');
end;
$$;
revoke all on function public.tasmee_config_ok(jsonb) from public, anon, authenticated;

create or replace function public.admin_tasmee_config()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  return (select jsonb_agg(jsonb_build_object('id', c.id, 'at', c.at, 'who', case when c.who is null then null else public.quran_name(c.who) end, 'x', c.x) order by c.id desc)
            from (select * from public.tasmee_config order by id desc limit 40) c);
end;
$$;
-- p_from: the settings the admin was looking at. Someone saved meanwhile → refused, not overwritten.
create or replace function public.admin_tasmee_config_set(p jsonb, p_from bigint)
returns bigint language plpgsql volatile security definer set search_path = public as $$
declare
  v_id bigint;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('tasmee_config', 0));
  if p_from is distinct from (select max(id) from public.tasmee_config) then raise exception 'تغيّرت الإعدادات من مشرف آخر. حدّث الصفحة ثم أعد المحاولة.' using errcode = '40001'; end if;
  insert into public.tasmee_config (who, x) values (auth.uid(), public.tasmee_config_ok(p)) returning id into v_id;
  return v_id;
end;
$$;

-- ── Usage: everyone, numbers only ───────────────────────────────────────────
create or replace function public.admin_tasmee_usage(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
  n integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  n := sp.d1 - sp.d0 + 1;
  return (
    with t as (select d.*, coalesce(u.is_anonymous, false) guest from public.tasmee_days d join auth.users u on u.id = d.user_id
                where d.takes + d.fails > 0 and (sp.who = 'all' or (sp.who = 'guest') = coalesce(u.is_anonymous, false))),
    a as (select * from t where day between sp.d0 and sp.d1 and takes > 0),
    u as (select user_id, bool_or(guest) guest, count(*) days from a group by user_id),
    f as (select user_id, min(day) d from t where takes > 0 group by user_id)
    select jsonb_build_object(
      'users', (select count(*) from u), 'guests', (select count(*) from u where guest), 'back', (select count(*) from u where days > 1),
      'new', (select count(*) from f where d between sp.d0 and sp.d1),
      'today', (select count(*) from t where day = sp.d1 and takes > 0), 'd7', (select count(distinct user_id) from t where day > sp.d1 - 7 and day <= sp.d1 and takes > 0),
      'takes', (select coalesce(sum(takes), 0) from a), 'ayat', (select coalesce(sum(ayat), 0) from a), 'words', (select coalesce(sum(words), 0) from a),
      'sec', (select coalesce(sum(sec), 0) from a), 'stops', (select coalesce(sum(stops), 0) from a),
      'fails', (select coalesce(sum(fails), 0) from t where day between sp.d0 and sp.d1),
      'prev', (select jsonb_build_object('users', count(distinct user_id), 'takes', coalesce(sum(takes), 0), 'ayat', coalesce(sum(ayat), 0)) from t where day between sp.d0 - n and sp.d0 - 1 and takes > 0),
      'series', (select coalesce(jsonb_agg(jsonb_build_array(day, users, takes, ayat) order by day), '[]'::jsonb)
                   from (select day, count(*) users, sum(takes) takes, sum(ayat) ayat from a group by day) x)));
end;
$$;

-- ── Improvement: from who shares ────────────────────────────────────────────
create or replace function public.admin_tasmee_quality(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  return (
    with r as (select id, at, inst, kind, day, model, os, late, ayat, words, stops, why, g, w, word, state from public.tasmee_reports where day between sp.d0 and sp.d1)
    select jsonb_build_object(
      'installs', (select count(distinct inst) from r), 'takes', (select count(*) from r where kind = 1),
      'ayat', (select coalesce(sum(ayat), 0) from r where kind = 1), 'words', (select coalesce(sum(words), 0) from r where kind = 1),
      'stops', (select coalesce(sum(stops), 0) from r where kind = 1), 'fails', (select count(*) from r where kind = 3),
      'why', (select coalesce(jsonb_object_agg(why, n), '{}'::jsonb) from (select why, count(*) n from r where kind = 2 and why is not null group by why) x),
      'state', (select coalesce(jsonb_object_agg(state, n), '{}'::jsonb) from (select state, count(*) n from r where kind = 2 group by state) x),
      'series', (select coalesce(jsonb_agg(jsonb_build_array(day, ayat, stops, wrong) order by day), '[]'::jsonb) from (
                   select day, coalesce(sum(ayat) filter (where kind = 1), 0) ayat, coalesce(sum(stops) filter (where kind = 1), 0) stops,
                          count(*) filter (where kind = 2 and why = 'right') wrong from r group by day) x),
      'worst', (select coalesce(jsonb_agg(jsonb_build_object('g', g, 'w', w, 'word', word, 'n', n, 'who', who) order by who desc, n desc), '[]'::jsonb) from (
                   select g, w, max(word) word, count(*) n, count(distinct inst) who from r
                    where kind = 2 and why = 'right' and g is not null and w is not null and state <> 'reader' group by g, w order by 5 desc, 4 desc limit 30) x),
      'phones', (select coalesce(jsonb_agg(jsonb_build_object('model', model, 'installs', installs, 'takes', takes, 'late', late, 'fails', fails, 'wrong', wrong) order by takes desc), '[]'::jsonb) from (
                   select coalesce(model, '—') model, count(distinct inst) installs, count(*) filter (where kind = 1) takes,
                          (percentile_cont(0.5) within group (order by late) filter (where kind = 1 and late is not null))::int late,
                          count(*) filter (where kind = 3) fails, count(*) filter (where kind = 2 and why = 'right') wrong
                     from r group by 1 order by 3 desc limit 60) x),
      'size', pg_total_relation_size('public.tasmee_reports')));
end;
$$;
-- p: span + { kind, state, why, model, inst, page, size }. The whole of one: admin_tasmee_one.
create or replace function public.admin_tasmee_reports(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sp record;
  v_size integer := least(greatest(coalesce((p->>'size')::int, 25), 1), 100);
  v_page integer := greatest(coalesce((p->>'page')::int, 0), 0);
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select * into sp from public.quran_span(p);
  return (
    with r as (select * from public.tasmee_reports t where t.day between sp.d0 and sp.d1
                 and (p->>'kind' is null or t.kind = (p->>'kind')::int) and (p->>'state' is null or t.state = p->>'state')
                 and (p->>'why' is null or t.why = p->>'why') and (p->>'model' is null or t.model = p->>'model')
                 and (p->>'inst' is null or t.inst = (p->>'inst')::uuid))
    select jsonb_build_object('total', (select count(*) from r),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', at, 'inst', left(inst::text, 8), 'kind', kind, 'model', model, 'os', os, 'app', app, 'late', late,
                 'a', a, 'b', b, 'ayat', ayat, 'words', words, 'stops', stops, 'why', why, 'g', g, 'w', w, 'word', word, 'state', state, 'note', note,
                 'heard', x->>'heard', 'said', x->>'said') order by id desc), '[]'::jsonb)
                 from (select * from r order by id desc limit v_size offset v_page * v_size) y)));
end;
$$;
create or replace function public.admin_tasmee_one(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  return (select to_jsonb(r) - 'by_user' - 'cid' from public.tasmee_reports r where r.id = p_id);
end;
$$;
create or replace function public.admin_tasmee_mark(p_id bigint, p_state text, p_note text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  update public.tasmee_reports set state = p_state, note = nullif(btrim(coalesce(p_note, '')), ''), by_user = auth.uid() where id = p_id;
end;
$$;
revoke all on function public.admin_tasmee_config(), public.admin_tasmee_config_set(jsonb, bigint), public.admin_tasmee_usage(jsonb), public.admin_tasmee_quality(jsonb),
  public.admin_tasmee_reports(jsonb), public.admin_tasmee_one(bigint), public.admin_tasmee_mark(bigint, text, text) from public, anon;
grant execute on function public.admin_tasmee_config(), public.admin_tasmee_config_set(jsonb, bigint), public.admin_tasmee_usage(jsonb), public.admin_tasmee_quality(jsonb),
  public.admin_tasmee_reports(jsonb), public.admin_tasmee_one(bigint), public.admin_tasmee_mark(bigint, text, text) to authenticated;
