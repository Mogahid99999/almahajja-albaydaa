-- 0194 — النوافذ المنبثقة (owner, 2026-12-18): an admin-made window (like the
-- update prompt) with text, an optional image, an optional video link and up to
-- three buttons. Every person who opens the app sees it once, until they close
-- it or press one of its buttons.
--
-- Storage classes (db-storage-engineering):
--   app_popups      — config, a handful of rows; kept until the admin deletes one.
--   app_popup_seen  — operational: one row per person per popup (~40 B + PK), i.e.
--                     ≈0.5 MB per popup at 10k people; removed with its popup
--                     (on delete cascade). Nothing else grows.
-- Both tables are closed to clients (RLS on, no policies): only the RPCs below.

create table if not exists public.app_popups (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(btrim(title)) between 1 and 120),
  body        text check (body is null or char_length(body) <= 2000),
  image_path  text check (image_path is null or image_path like 'broadcasts/%'),
  video_url   text check (video_url is null or (video_url ~* '^https://' and char_length(video_url) <= 500)),
  buttons     jsonb not null default '[]'::jsonb check (jsonb_typeof(buttons) = 'array' and jsonb_array_length(buttons) <= 3),
  audience    text not null default 'all' check (audience in ('all', 'registered', 'guests')),
  platform    text not null default 'all' check (platform in ('all', 'android', 'ios')),
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz,
  active      boolean not null default true,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.app_popup_seen (
  popup_id  uuid not null references public.app_popups(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  -- 0 = closed, 1..3 = the button pressed
  action    smallint not null check (action between 0 and 3),
  at        timestamptz not null default now(),
  primary key (popup_id, user_id)
);
create index if not exists app_popup_seen_user on public.app_popup_seen (user_id);

alter table public.app_popups enable row level security;
alter table public.app_popup_seen enable row level security;
revoke all on public.app_popups, public.app_popup_seen from anon, authenticated;

-- Buttons: [{label 1–40 chars, url: https://… or an in-app «/…» route}], max 3.
create or replace function public.popup_buttons_ok(b jsonb)
returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(b) = 'array'
     and jsonb_array_length(b) <= 3
     and not exists (
       select 1 from jsonb_array_elements(b) e
        where jsonb_typeof(e) <> 'object'
           or char_length(btrim(coalesce(e->>'label', ''))) not between 1 and 40
           or char_length(coalesce(e->>'url', '')) not between 1 and 500
           or not (e->>'url' ~* '^https://' or e->>'url' ~ '^/([^/]|$)')
     );
$$;

-- ---------------------------------------------------------------------------
-- Student side
-- ---------------------------------------------------------------------------

-- The next popup this person has not answered yet (newest first), or null.
create or replace function public.popup_next(p_platform text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'id', p.id, 'title', p.title, 'body', p.body, 'image_path', p.image_path,
           'video_url', p.video_url, 'buttons', p.buttons)
    from public.app_popups p
   where auth.uid() is not null
     and p.active
     and p.starts_at <= now()
     and (p.ends_at is null or p.ends_at > now())
     and (p.platform = 'all' or p.platform = p_platform)
     and (p.audience = 'all'
          or (p.audience = 'guests' and public.is_guest())
          or (p.audience = 'registered' and not public.is_guest()))
     and not exists (
       select 1 from public.app_popup_seen s where s.popup_id = p.id and s.user_id = auth.uid())
   order by p.starts_at desc
   limit 1;
$$;

-- Closed (0) or pressed a button (1..3). Idempotent: the first answer stays.
create or replace function public.popup_done(p_id uuid, p_action int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_action is null or p_action < 0 or p_action > 3 then
    raise exception 'bad action' using errcode = '22023';
  end if;
  insert into public.app_popup_seen (popup_id, user_id, action)
  select p.id, auth.uid(), p_action from public.app_popups p where p.id = p_id
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin side (is_admin only: a popup reaches everyone)
-- ---------------------------------------------------------------------------

create or replace function public.admin_popups()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc)
      from (
        select p.id, p.title, p.body, p.image_path, p.video_url, p.buttons, p.audience,
               p.platform, p.starts_at, p.ends_at, p.active, p.created_at, p.updated_at,
               (select count(*) from public.app_popup_seen s where s.popup_id = p.id) as seen,
               (select count(*) from public.app_popup_seen s where s.popup_id = p.id and s.action = 0) as closed,
               (select coalesce(jsonb_agg(c order by a), '[]'::jsonb) from (
                  select a, count(s.user_id) as c
                    from generate_series(1, greatest(jsonb_array_length(p.buttons), 0)) a
                    left join public.app_popup_seen s on s.popup_id = p.id and s.action = a
                   group by a) t) as pressed
          from public.app_popups p
      ) x), '[]'::jsonb);
end;
$$;

-- Create (no id) or update (id). Returns the id.
create or replace function public.admin_popup_save(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_buttons jsonb := coalesce(p->'buttons', '[]'::jsonb);
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not public.popup_buttons_ok(v_buttons) then
    raise exception 'bad buttons' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.app_popups (title, body, image_path, video_url, buttons, audience, platform,
                                   starts_at, ends_at, active, created_by)
    values (btrim(p->>'title'), nullif(btrim(coalesce(p->>'body', '')), ''), nullif(p->>'image_path', ''),
            nullif(btrim(coalesce(p->>'video_url', '')), ''), v_buttons,
            coalesce(p->>'audience', 'all'), coalesce(p->>'platform', 'all'),
            coalesce((p->>'starts_at')::timestamptz, now()), (p->>'ends_at')::timestamptz,
            coalesce((p->>'active')::boolean, true), auth.uid())
    returning id into v_id;
  else
    update public.app_popups set
      title = btrim(p->>'title'),
      body = nullif(btrim(coalesce(p->>'body', '')), ''),
      image_path = nullif(p->>'image_path', ''),
      video_url = nullif(btrim(coalesce(p->>'video_url', '')), ''),
      buttons = v_buttons,
      audience = coalesce(p->>'audience', audience),
      platform = coalesce(p->>'platform', platform),
      starts_at = coalesce((p->>'starts_at')::timestamptz, starts_at),
      ends_at = (p->>'ends_at')::timestamptz,
      active = coalesce((p->>'active')::boolean, active),
      updated_at = now()
     where id = v_id;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_popup_delete(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_image text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.app_popups where id = p_id returning image_path into v_image;
  return v_image; -- the client removes the R2 object
end;
$$;

revoke all on function public.popup_buttons_ok(jsonb) from public, anon, authenticated;
revoke all on function public.popup_next(text), public.popup_done(uuid, int),
  public.admin_popups(), public.admin_popup_save(jsonb), public.admin_popup_delete(uuid)
  from public, anon;
grant execute on function public.popup_next(text), public.popup_done(uuid, int),
  public.admin_popups(), public.admin_popup_save(jsonb), public.admin_popup_delete(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- R2 read gate: a popup's image (uploaded under broadcasts/) is readable while
-- the popup exists. Everything else is the live definition (0160).
-- ---------------------------------------------------------------------------
create or replace function public.can_read_storage_object(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_key like 'lectures/%' then
      public.is_lecture_manager()
      or exists (
        select 1 from public.lectures l
        where l.audio_path = p_key and l.status = 'published'
      )
    when p_key like 'attachments/%' then
      public.is_lecture_manager()
      or exists (
        select 1 from public.attachments a
        where a.storage_path = p_key
          and (
            a.section_id is not null
            or exists (
              select 1 from public.lectures l
              where l.id = a.lecture_id and l.status = 'published'
            )
          )
      )
    when p_key like 'broadcasts/%' then
      exists (
        select 1 from public.broadcasts b
        where (b.image_path = p_key or b.audio_path = p_key) and b.deleted_at is null
      )
      or exists (select 1 from public.app_popups pp where pp.image_path = p_key)
      -- Ticket-reply images live under broadcasts/ too — allow the admin or the
      -- ticket owner to read them, no one else.
      or exists (
        select 1
          from public.feedback_messages m
          join public.feedback f on f.id = m.feedback_id
         where m.image_path = p_key
           and (public.is_admin() or f.user_id = auth.uid())
      )
    when p_key like 'answers/%' then
      public.is_moderator()
      or exists (
        select 1 from public.questions q
        where q.answer_audio_path = p_key
          and (q.asker_id = auth.uid() or (q.audience = 'public' and q.status = 'answered'))
      )
      or exists (
        select 1 from public.question_answers a
        join public.questions q on q.id = a.question_id
        where a.audio_path = p_key
          and (q.asker_id = auth.uid() or (q.audience = 'public' and q.status = 'answered'))
      )
    else false
  end;
$$;
grant execute on function public.can_read_storage_object(text) to authenticated;
