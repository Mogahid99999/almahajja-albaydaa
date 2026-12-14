-- =============================================================================
-- 0184_live_comment_replies.sql
-- المَحجّة البَيْضَاء — replies to live comments, Facebook-style (owner 2026-12-14):
--   «امكانية الرد على التعليق، يمكن الرد عليه اكثر من مرة و اكثر من شخص».
--
--   * live_comments.parent_id: ONE level. A reply to a reply is stored under the
--     top comment (the app prefixes «@name»), so a thread never nests deeper.
--   * live_post_comment gains p_parent (default null): the 5-argument calls of the
--     live-control already deployed keep working. A parent of another session, or
--     a deleted one → 'live_comment:invalid_target'. Every comment rule (live,
--     closed, present, blocked, blocked words, 10 s rate limit) applies to replies.
--   * Deleting a comment (author, moderator, block) deletes its replies too
--     (trigger) — every read path already skips deleted rows.
--   * A reply can't be pinned (live_set_comment_pinned → invalid_target).
--   * A reply locks its comment (FOR SHARE) and get_live_comments skips a reply
--     whose comment is deleted: no reply ever outlives its comment.
--   * Public shape (live_comment_json) + `parent` on a reply only. Old apps ignore it
--     and show a reply as an ordinary comment.
--
-- Requires 0147, 0182, 0183. Append-only, idempotent.
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

-- 1. Column ------------------------------------------------------------------------
alter table public.live_comments
  add column if not exists parent_id uuid
    references public.live_comments (id) on delete cascade;

create index if not exists live_comments_parent_idx
  on public.live_comments (parent_id) where parent_id is not null;

-- 2. Public shape: + parent ----------------------------------------------------------
create or replace function public.live_comment_json(
  c              public.live_comments,
  p_viewer       uuid,
  p_with_mine    boolean default false,
  p_with_deleted boolean default false
)
returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
           'id',       c.id,
           'kind',     c.kind,
           'text',     c.body,
           'name',     case when c.show_name then c.display_name end,
           'gender',   c.gender,
           'answered', c.answered_at is not null,
           'edited',   c.edited_at is not null,
           'at',       to_char(c.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      -- 0184: only a reply carries `parent` (a top comment keeps the 0182 shape).
      || case when c.parent_id is not null
              then jsonb_build_object('parent', c.parent_id)
              else '{}'::jsonb end
      || case when p_with_mine
              then jsonb_build_object('mine', coalesce(p_viewer is not null and c.user_id = p_viewer, false))
              else '{}'::jsonb end
      || case when p_with_deleted
              then jsonb_build_object('deleted', c.deleted_at is not null)
              else '{}'::jsonb end;
$$;
revoke all on function public.live_comment_json(public.live_comments, uuid, boolean, boolean)
  from public, anon, authenticated;

-- 3. live_post_comment + p_parent (0182 body otherwise unchanged) ----------------------
drop function if exists public.live_post_comment(uuid, uuid, text, text, boolean);

create or replace function public.live_post_comment(
  p_session   uuid,
  p_user      uuid,
  p_kind      text,
  p_body      text,
  p_anonymous boolean,
  p_parent    uuid default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_body   text := btrim(coalesce(p_body, ''));
  v_status public.live_status;
  v_closed boolean;
  p        public.live_participants%rowtype;
  v_show   boolean;
  v_name   text;
  v_parent uuid;
  c        public.live_comments%rowtype;
begin
  if p_user is null then
    raise exception 'live_comment:forbidden';
  end if;
  if p_kind is null or p_kind not in ('comment', 'question') then
    raise exception 'live_comment:bad_request';
  end if;

  select s.status, s.comments_closed into v_status, v_closed from public.live_sessions s where s.id = p_session;
  if not found then
    raise exception 'live_comment:not_found';
  end if;
  if v_status <> 'live' then
    raise exception 'live_comment:not_live';
  end if;

  if coalesce((select u.is_anonymous from auth.users u where u.id = p_user), true) then
    raise exception 'live_comment:guest_cannot_comment';
  end if;

  if v_closed and not public.live_comment_is_moderator(p_session, p_user) then
    raise exception 'live_comment:closed';
  end if;

  select * into p
    from public.live_participants lp
   where lp.session_id = p_session and lp.user_id = p_user
     for update;
  if not found or not (p.present or p.left_at is null) then
    raise exception 'live_comment:not_present';
  end if;

  if exists (select 1 from public.live_comment_blocks b
              where b.session_id = p_session and b.user_id = p_user) then
    raise exception 'live_comment:blocked';
  end if;

  -- A reply: its parent must be a live comment of this session; a reply to a
  -- reply goes under the top comment (one level).
  if p_parent is not null then
    select coalesce(x.parent_id, x.id) into v_parent
      from public.live_comments x
     where x.id = p_parent and x.session_id = p_session and x.deleted_at is null;
    if v_parent is null then
      raise exception 'live_comment:invalid_target';
    end if;
    -- Lock the top comment (FOR SHARE): a delete running now either waits for
    -- this reply (and its trigger then deletes it too) or has committed, and the
    -- re-read below sees deleted_at — never a reply living under a deleted comment.
    perform 1 from public.live_comments t
      where t.id = v_parent and t.session_id = p_session and t.deleted_at is null
        for share;
    if not found then
      raise exception 'live_comment:invalid_target';
    end if;
  end if;

  if char_length(v_body) = 0 then
    raise exception 'live_comment:empty';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'live_comment:too_long';
  end if;
  if public.contains_blocked_word(v_body) then
    raise exception 'live_comment:blocked_words';
  end if;

  if exists (select 1 from public.live_comments x
              where x.session_id = p_session and x.user_id = p_user
                and x.created_at > now() - interval '10 seconds') then
    raise exception 'live_comment:rate_limited';
  end if;

  v_show := not coalesce(p_anonymous, true)
            and not (p.gender = 'f' and p.hidden_name);
  if v_show then
    v_name := left(nullif(btrim(regexp_replace(coalesce(p.display_name, ''), '\s+', ' ', 'g')), ''), 60);
    if v_name is null then
      v_name := case
                  when p.role in ('host', 'moderator') then
                    case p.gender when 'f' then 'مشرفة' else 'مشرف' end
                  else
                    case p.gender when 'f' then 'طالبة' else 'طالب' end
                end;
    end if;
  end if;

  insert into public.live_comments (session_id, user_id, kind, body, show_name, display_name, gender, parent_id)
  values (p_session, p_user, p_kind, v_body, v_show, case when v_show then v_name end, p.gender, v_parent)
  returning * into c;

  return public.live_comment_json(c, null, false, false);
end;
$$;
revoke all on function public.live_post_comment(uuid, uuid, text, text, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.live_post_comment(uuid, uuid, text, text, boolean, uuid)
  to service_role;

-- 4. Deleting a comment deletes its replies --------------------------------------------
create or replace function public.live_comment_delete_replies()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null and new.parent_id is null then
    update public.live_comments
       set deleted_at = new.deleted_at, deleted_by = new.deleted_by
     where parent_id = new.id and deleted_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.live_comment_delete_replies() from public, anon, authenticated;

drop trigger if exists live_comment_delete_replies on public.live_comments;
create trigger live_comment_delete_replies
  after update of deleted_at on public.live_comments
  for each row execute function public.live_comment_delete_replies();

-- 5. A reply is never pinned (0183 body + the reply check) --------------------------
create or replace function public.live_set_comment_pinned(
  p_session uuid,
  p_actor   uuid,
  p_comment uuid
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.live_sessions%rowtype;
  c public.live_comments%rowtype;
begin
  select * into s from public.live_sessions x where x.id = p_session for update;
  if not found then
    raise exception 'live_comment:not_found';
  end if;
  if not public.live_comment_is_moderator(p_session, p_actor) then
    raise exception 'live_comment:forbidden';
  end if;
  if s.status not in ('green', 'live') then
    raise exception 'live_comment:not_live';
  end if;

  if p_comment is null then
    if s.pinned_comment_id is null then
      return jsonb_build_object('pinned', null, 'changed', false);
    end if;
    update public.live_sessions set pinned_comment_id = null where id = p_session;
    return jsonb_build_object('pinned', null, 'changed', true);
  end if;

  select * into c from public.live_comments x
   where x.id = p_comment and x.session_id = p_session;
  if not found or c.deleted_at is not null then
    raise exception 'live_comment:not_found';
  end if;
  if c.parent_id is not null then
    raise exception 'live_comment:invalid_target';
  end if;
  if s.pinned_comment_id is distinct from c.id then
    update public.live_sessions set pinned_comment_id = c.id where id = p_session;
    return jsonb_build_object('pinned', public.live_comment_json(c, null, false, false), 'changed', true);
  end if;
  return jsonb_build_object('pinned', public.live_comment_json(c, null, false, false), 'changed', false);
end;
$$;
revoke all on function public.live_set_comment_pinned(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.live_set_comment_pinned(uuid, uuid, uuid) to service_role;

-- 6. get_live_comments (0147 body) + never a reply whose comment is deleted ----------
create or replace function public.get_live_comments(p_session uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_staff  boolean := public.is_content_manager() or public.is_sheikh();
  v_status public.live_status;
begin
  if v_uid is null then
    raise exception 'غير مصرح' using errcode = '42501';
  end if;
  if not v_staff then
    select s.status into v_status from public.live_sessions s where s.id = p_session;
    if v_status is null
       or v_status not in ('green', 'live')
       or not exists (select 1 from public.live_participants lp
                       where lp.session_id = p_session and lp.user_id = v_uid) then
      raise exception 'غير مصرح' using errcode = '42501';
    end if;
  end if;

  return coalesce((
    select jsonb_agg(public.live_comment_json(t.c, v_uid, true, false)
                     order by (t.c).created_at, (t.c).id)
      from (select x as c
              from public.live_comments x
             where x.session_id = p_session and x.deleted_at is null
               and (x.parent_id is null
                    or exists (select 1 from public.live_comments p
                                where p.id = x.parent_id and p.deleted_at is null))
             order by x.created_at desc, x.id desc
             limit 500) t
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.get_live_comments(uuid) from public, anon;
grant execute on function public.get_live_comments(uuid) to authenticated;
