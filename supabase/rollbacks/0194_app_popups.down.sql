-- Rollback of 0194: restores the 0160 read gate, drops the popup functions and
-- tables (popups and who answered them are lost — export first if needed).
begin;
drop function if exists public.popup_next(text);
drop function if exists public.popup_done(uuid, int);
drop function if exists public.admin_popups();
drop function if exists public.admin_popup_save(jsonb);
drop function if exists public.admin_popup_delete(uuid);
drop function if exists public.popup_buttons_ok(jsonb);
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
drop table if exists public.app_popup_seen;
drop table if exists public.app_popups;
commit;
