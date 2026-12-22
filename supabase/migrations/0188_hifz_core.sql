-- =============================================================================
-- 0188_hifz_core.sql
-- المَحجّة البَيْضَاء — منظومة الحفظ, phase م3: what the student did and set up,
-- kept for all their phones (TRD 4.3, 6.1).
--
--   hifz_users   one row per student: `rev`, the number of their last change.
--   hifz_events  one row per thing done. Business facts: never dropped by us.
--   hifz_docs    one row per thing set up (portion, cycle, goal, note …),
--                replaced whole; body null = deleted. Kept.
--   hifz_sync(p) the only way in and out: takes a phone's changes, answers the
--                changes of the others. Sending the same thing twice changes nothing.
--
-- Nothing here is readable or writable by a client directly, guests are
-- refused, and the caller may only ever touch their own rows.
-- No Quran text is stored: ayat are numbers 0–6235.
--
-- Left for the phase that first reads them (م5): hifz_days, quran_ayah_weight.
--
-- Append-only, idempotent.
-- Rollback: supabase/rollbacks/0188_hifz_core.down.sql (keeps the rows).
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

create table if not exists public.hifz_users (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  -- The student in the two tables below: 4 bytes instead of 16, in every row and index.
  u         serial unique,
  rev       integer not null default 0,
  -- How many new rows were taken today (a limit, not a fact).
  new_day   date not null default current_date,
  new_count integer not null default 0
);

create table if not exists public.hifz_events (
  u         integer not null references public.hifz_users(u) on delete cascade,
  rev       integer not null,
  id        uuid not null,
  edited_at bigint not null,            -- ms since 1970, the server's clock
  dur       integer,                    -- seconds
  day       smallint not null,          -- the student's day, 0 = 1970-01-01
  kind      smallint not null,          -- hifz_kinds()
  self      smallint,
  rp        smallint,                   -- times repeated
  deleted   boolean not null default false,
  nw        int4multirange,             -- newly memorized
  ks        int4multirange,             -- gone over
  pr        int4multirange,             -- worked on, not memorized yet
  rm        int4multirange,             -- taken out
  src       text,
  x         jsonb,                      -- the rest: note, quiz, n, and what later versions add
  primary key (u, id)
);
create unique index if not exists hifz_events_rev on public.hifz_events (u, rev);

create table if not exists public.hifz_docs (
  u         integer not null references public.hifz_users(u) on delete cascade,
  rev       integer not null,
  kind      text not null,
  key       text not null,
  edited_at bigint not null,
  body      jsonb,
  primary key (u, kind, key)
);
create unique index if not exists hifz_docs_rev on public.hifz_docs (u, rev);

alter table public.hifz_users  enable row level security;
alter table public.hifz_events enable row level security;
alter table public.hifz_docs   enable row level security;
revoke all on public.hifz_users, public.hifz_events, public.hifz_docs from public, anon, authenticated;
revoke all on sequence public.hifz_users_u_seq from public, anon, authenticated;

-- ── Small pieces ────────────────────────────────────────────────────────────
create or replace function public.hifz_kinds()
returns text[] language sql immutable parallel safe set search_path = public as $$
  select array['new','review','test','random','prior','remove','external','quiz'];
$$;

-- [[0,6],[10,12]] ↔ {[0,7),[10,13)}. Refuses anything outside the mushaf.
create or replace function public.hifz_to_ranges(p jsonb)
returns int4multirange language plpgsql immutable parallel safe set search_path = public as $$
declare
  v int4multirange;
begin
  if p is null or p = 'null'::jsonb or p = '[]'::jsonb then return null; end if;
  if jsonb_array_length(p) > 700 then raise exception 'hifz: too many ranges'; end if;
  select range_agg(int4range((s->>0)::int, (s->>1)::int, '[]')) into v from jsonb_array_elements(p) s;
  if not v <@ int4multirange(int4range(0, 6236)) or exists (select 1 from jsonb_array_elements(p) s where (s->>0)::int > (s->>1)::int) then
    raise exception 'hifz: not in the mushaf';
  end if;
  return v;
end;
$$;
create or replace function public.hifz_from_ranges(p int4multirange)
returns jsonb language sql immutable parallel safe set search_path = public as $$
  select jsonb_agg(jsonb_build_array(lower(r), upper(r) - 1) order by r) from unnest(p) r;
$$;

create or replace function public.hifz_event_json(e public.hifz_events)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('id', e.id, 'day', e.day, 'at', e.edited_at, 'rev', e.rev, 'deleted', e.deleted,
    'body', coalesce(e.x, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
      'kind', (public.hifz_kinds())[e.kind], 'self', e.self, 'rp', e.rp, 'dur', e.dur, 'src', e.src,
      'nw', public.hifz_from_ranges(e.nw), 'ks', public.hifz_from_ranges(e.ks),
      'pr', public.hifz_from_ranges(e.pr), 'rm', public.hifz_from_ranges(e.rm))));
$$;
create or replace function public.hifz_doc_json(d public.hifz_docs)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('kind', d.kind, 'key', d.key, 'at', d.edited_at, 'rev', d.rev, 'body', d.body);
$$;

revoke all on function public.hifz_kinds(), public.hifz_to_ranges(jsonb), public.hifz_from_ranges(int4multirange),
  public.hifz_event_json(public.hifz_events), public.hifz_doc_json(public.hifz_docs) from public, anon, authenticated;

-- ── The exchange ────────────────────────────────────────────────────────────
-- p: { uid, rev, now, events: [{id, day, at, base, deleted, body}],
--      docs: [{kind, key, at, base, body}] }
--    uid   the account the phone's file belongs to; rev its last change known there;
--    now   the phone's clock, so that `at` can be put on ours. at = 0: give way to
--          whatever is already here.
--    base  the rev of the version it was edited over. Still the one here: the edit is
--          newer, whatever the clocks say. Otherwise the later `at` wins.
-- Answers { now, rev, more, reset, ok: [[name, at, rev]], no: [[name, why]], events, docs }
--    now   our clock: the phone puts `at` back on its own with it.
--    name  an event's id, or kind:key. ok: it is here as sent. no: 'bad' | 'later'.
--    events/docs  what changed elsewhere, and what won over something just sent.
--    reset  the phone knows of changes we do not have (a backup was restored
--           here): it must send everything again.
create or replace function public.hifz_sync(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c_max_events  constant int := 200;
  c_max_docs    constant int := 100;
  c_page        constant int := 500;
  c_day_events  constant int := 100;   -- things done in one day of the student
  c_new_rows    constant int := 3000;  -- new rows taken in one day
  v_uid    uuid := auth.uid();
  v_u      integer;
  v_now    bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_shift  bigint;
  v_since  bigint;
  v_rev    integer;
  v_start  integer;
  v_new    int;
  v_reset  boolean := false;
  v_ok     jsonb := '[]'::jsonb;
  v_no     jsonb := '[]'::jsonb;
  v_lost_e uuid[] := '{}';
  v_lost_d text[] := '{}';
  v_ev     public.hifz_events;
  v_was    public.hifz_events;
  v_dc     public.hifz_docs;
  v_old    public.hifz_docs;
  v_last   integer;
  v_count  int;
  v_evs    jsonb;
  v_docs   jsonb;
  r        jsonb;
  b        jsonb;
begin
  if v_uid is null or (p->>'uid')::uuid is distinct from v_uid then
    raise exception 'hifz: not this account' using errcode = '42501';
  end if;
  if public.is_guest() then raise exception 'hifz: guest' using errcode = '42501'; end if;
  if not public.hifz_flag_for_caller('hifz_enabled') then raise exception 'hifz: off' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p->'events', '[]'::jsonb)) > c_max_events
     or jsonb_array_length(coalesce(p->'docs', '[]'::jsonb)) > c_max_docs then
    raise exception 'hifz: too much at once' using errcode = '22023';
  end if;
  v_shift := v_now - (p->>'now')::bigint;
  v_since := greatest(coalesce((p->>'rev')::bigint, 0), 0);

  insert into public.hifz_users (user_id) values (v_uid) on conflict do nothing;
  -- One phone at a time: every change gets its number in the order it is kept.
  select u.u, u.rev, case when u.new_day = current_date then u.new_count else 0 end
    into v_u, v_rev, v_new from public.hifz_users u where u.user_id = v_uid for update;
  v_start := v_rev;
  if v_since > v_rev then
    v_reset := true;
    v_since := 0;
  end if;

  for r in select e from jsonb_array_elements(coalesce(p->'events', '[]'::jsonb)) e loop
    begin
      b := r->'body';
      v_ev := null;
      v_ev.u := v_u;
      v_ev.id := (r->>'id')::uuid;
      v_ev.edited_at := case when (r->>'at')::bigint <= 0 then 0 else least(greatest((r->>'at')::bigint + v_shift, 1), v_now) end;
      v_ev.day := (r->>'day')::smallint;
      v_ev.deleted := coalesce((r->>'deleted')::boolean, false);
      v_ev.kind := array_position(public.hifz_kinds(), b->>'kind');
      v_ev.self := (b->>'self')::smallint;
      v_ev.rp := (b->>'rp')::smallint;
      v_ev.dur := round((b->>'dur')::numeric)::int;
      v_ev.src := b->>'src';
      v_ev.nw := public.hifz_to_ranges(b->'nw');
      v_ev.ks := public.hifz_to_ranges(b->'ks');
      v_ev.pr := public.hifz_to_ranges(b->'pr');
      v_ev.rm := public.hifz_to_ranges(b->'rm');
      v_ev.x := nullif(b - array['kind','self','rp','dur','src','nw','ks','pr','rm'], '{}'::jsonb);
      if v_ev.kind is null or v_ev.day < 0 or v_ev.self not between 0 and 3 or v_ev.rp < 0 or v_ev.dur not between 0 and 86400
         or length(v_ev.src) > 80 or length(b->>'note') > 1000 or octet_length(v_ev.x::text) > 8192 then
        raise exception 'hifz: out of bounds';
      end if;
    exception when others then
      v_no := v_no || jsonb_build_array(jsonb_build_array(left(r->>'id', 40), 'bad'));
      continue;
    end;

    select * into v_was from public.hifz_events h where h.u = v_u and h.id = v_ev.id;
    if not found then
      -- Tomorrow at most: the earliest time zone is 14 hours ahead of ours.
      if v_ev.day > (current_date - date '1970-01-01') + 1 or v_new >= c_new_rows
         or (select count(*) from public.hifz_events h where h.u = v_u and h.day = v_ev.day) >= c_day_events then
        v_no := v_no || jsonb_build_array(jsonb_build_array(v_ev.id, 'later'));
        continue;
      end if;
      v_rev := v_rev + 1;
      v_new := v_new + 1;
      v_ev.rev := v_rev;
      insert into public.hifz_events select v_ev.*;
    else
      v_ev.rev := v_was.rev;
      if (v_ev.day, v_ev.kind, v_ev.self, v_ev.rp, v_ev.dur, v_ev.src, v_ev.deleted, v_ev.nw, v_ev.ks, v_ev.pr, v_ev.rm, v_ev.x)
         is not distinct from
         (v_was.day, v_was.kind, v_was.self, v_was.rp, v_was.dur, v_was.src, v_was.deleted, v_was.nw, v_was.ks, v_was.pr, v_was.rm, v_was.x) then
        v_ev.edited_at := v_was.edited_at;  -- already here: the answer did not reach the phone
      elsif v_ev.edited_at <= v_was.edited_at and (r->>'base')::int is distinct from v_was.rev then
        v_lost_e := v_lost_e || v_ev.id;
        continue;
      else
        v_rev := v_rev + 1;
        v_ev.rev := v_rev;
        v_ev.edited_at := greatest(v_ev.edited_at, v_was.edited_at + 1);
        update public.hifz_events h
           set rev = v_ev.rev, edited_at = v_ev.edited_at, dur = v_ev.dur, day = v_ev.day, kind = v_ev.kind, self = v_ev.self, rp = v_ev.rp,
               deleted = v_ev.deleted, nw = v_ev.nw, ks = v_ev.ks, pr = v_ev.pr, rm = v_ev.rm, src = v_ev.src, x = v_ev.x
         where h.u = v_u and h.id = v_ev.id;
      end if;
    end if;
    v_ok := v_ok || jsonb_build_array(jsonb_build_array(v_ev.id, v_ev.edited_at, v_ev.rev));
  end loop;

  for r in select d from jsonb_array_elements(coalesce(p->'docs', '[]'::jsonb)) d loop
    begin
      v_dc := null;
      v_dc.u := v_u;
      v_dc.kind := r->>'kind';
      v_dc.key := r->>'key';
      v_dc.edited_at := case when (r->>'at')::bigint <= 0 then 0 else least(greatest((r->>'at')::bigint + v_shift, 1), v_now) end;
      v_dc.body := nullif(r->'body', 'null'::jsonb);
      if v_dc.kind is null or v_dc.kind !~ '^[a-z]{1,16}$' or v_dc.key is null or v_dc.key !~ '^[A-Za-z0-9_-]{1,64}$'
         or octet_length(v_dc.body::text) > 32768 then
        raise exception 'hifz: out of bounds';
      end if;
    exception when others then
      v_no := v_no || jsonb_build_array(jsonb_build_array(left(concat(r->>'kind', ':', r->>'key'), 90), 'bad'));
      continue;
    end;

    select * into v_old from public.hifz_docs h where h.u = v_u and h.kind = v_dc.kind and h.key = v_dc.key;
    if not found then
      if v_new >= c_new_rows then
        v_no := v_no || jsonb_build_array(jsonb_build_array(v_dc.kind || ':' || v_dc.key, 'later'));
        continue;
      end if;
      v_rev := v_rev + 1;
      v_new := v_new + 1;
      v_dc.rev := v_rev;
      insert into public.hifz_docs select v_dc.*;
    elsif v_dc.body is not distinct from v_old.body then
      v_dc.edited_at := v_old.edited_at;
      v_dc.rev := v_old.rev;
    elsif v_dc.edited_at <= v_old.edited_at and (r->>'base')::int is distinct from v_old.rev then
      v_lost_d := v_lost_d || (v_dc.kind || ':' || v_dc.key);
      continue;
    else
      v_rev := v_rev + 1;
      v_dc.rev := v_rev;
      v_dc.edited_at := greatest(v_dc.edited_at, v_old.edited_at + 1);
      update public.hifz_docs h set rev = v_rev, edited_at = v_dc.edited_at, body = v_dc.body
       where h.u = v_u and h.kind = v_dc.kind and h.key = v_dc.key;
    end if;
    v_ok := v_ok || jsonb_build_array(jsonb_build_array(v_dc.kind || ':' || v_dc.key, v_dc.edited_at, v_dc.rev));
  end loop;

  if v_rev > v_start then
    update public.hifz_users u set rev = v_rev, new_day = current_date, new_count = v_new where u.user_id = v_uid;
  end if;

  -- What changed before this call, a page at a time.
  select count(*), max(q.rev) into v_count, v_last from (
    select z.rev from (
      (select h.rev from public.hifz_events h where h.u = v_u and h.rev > v_since and h.rev <= v_start order by h.rev limit c_page)
      union all
      (select h.rev from public.hifz_docs h where h.u = v_u and h.rev > v_since and h.rev <= v_start order by h.rev limit c_page)
    ) z order by z.rev limit c_page) q;
  if v_count < c_page then v_last := v_start; end if;
  select coalesce(jsonb_agg(public.hifz_event_json(h) order by h.rev), '[]'::jsonb) into v_evs
    from public.hifz_events h where h.u = v_u and ((h.rev > v_since and h.rev <= v_last) or h.id = any (v_lost_e));
  select coalesce(jsonb_agg(public.hifz_doc_json(h) order by h.rev), '[]'::jsonb) into v_docs
    from public.hifz_docs h where h.u = v_u and ((h.rev > v_since and h.rev <= v_last) or h.kind || ':' || h.key = any (v_lost_d));

  return jsonb_build_object(
    'now', v_now, 'rev', case when v_last < v_start then v_last else v_rev end, 'more', v_last < v_start, 'reset', v_reset,
    'ok', v_ok, 'no', v_no, 'events', v_evs, 'docs', v_docs);
end;
$$;
revoke all on function public.hifz_sync(jsonb) from public, anon;
grant execute on function public.hifz_sync(jsonb) to authenticated;

-- ── app_open: tells the phone whether there is anything to fetch ────────────
create or replace function public.hifz_open()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'enabled', f.on_,
    'social',  f.on_ and public.hifz_flag_for_caller('hifz_social_enabled'),
    'pair',    f.on_ and public.hifz_flag_for_caller('hifz_pair_enabled'))
    || coalesce((select jsonb_build_object('rev', u.rev) from public.hifz_users u where f.on_ and u.user_id = auth.uid()), '{}'::jsonb)
    from (select public.hifz_flag_for_caller('hifz_enabled') as on_) f;
$$;
revoke all on function public.hifz_open() from public, anon;
grant execute on function public.hifz_open() to authenticated, service_role;
