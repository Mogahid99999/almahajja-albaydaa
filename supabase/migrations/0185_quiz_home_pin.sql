-- =============================================================================
-- 0185_quiz_home_pin.sql
-- المَحجّة البَيْضَاء — a quiz pinned on Home as a card (owner 2026-12-14: «وضع
-- الاختبار كبطاقة في الصفحة الرئيسية بحيث يمكن الوصول للاختبار و فتحه من الصفحة
-- الرئيسية مباشرة»; the admin chooses which quiz).
--
--   * quizzes.home_pinned_at: null = not on Home; the newest pin shows first.
--     Pinning touches none of the columns the publish trigger watches
--     (quizzes_notify_published), so it never notifies anyone.
--   * admin_set_quiz_home_pinned(quiz, pinned) — quiz managers only (admin,
--     sheikh, publisher: is_quiz_manager), else 'forbidden'.
--   * get_home_quizzes() — what the Home card reads: pinned + published + open
--     quizzes in a section the viewer may see (same rule as get_home_page),
--     newest pin first, at most 3, with my status ('none' | 'done') and my best
--     percentage. A separate small RPC: get_home_page (and the apps already
--     installed) are untouched.
--
-- Requires 0017, 0049, 0118, 0166. Append-only, idempotent.
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

alter table public.quizzes add column if not exists home_pinned_at timestamptz;

create index if not exists quizzes_home_pinned_idx
  on public.quizzes (home_pinned_at desc) where home_pinned_at is not null;

create or replace function public.admin_set_quiz_home_pinned(p_quiz uuid, p_pinned boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_quiz_manager() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_pinned is null then
    raise exception 'bad_request';
  end if;
  update public.quizzes
     set home_pinned_at = case when p_pinned then now() end
   where id = p_quiz;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;
revoke all on function public.admin_set_quiz_home_pinned(uuid, boolean) from public, anon;
grant execute on function public.admin_set_quiz_home_pinned(uuid, boolean) to authenticated;

create or replace function public.get_home_quizzes()
returns table (
  quiz_id        uuid,
  title          text,
  section_id     uuid,
  section_title  text,
  question_count integer,
  my_status      text,
  my_percent     integer
)
language sql stable security definer set search_path = public as $$
  with mine as (
    select coalesce(public.is_content_manager(), false) as staff,
           (select p.gender from public.profiles p where p.id = auth.uid()) as gender
  ),
  pinned as (
    select z.*
      from public.quizzes z, mine
     where z.home_pinned_at is not null
       and z.status = 'published'
       and public.quiz_availability(z.availability_mode, z.available_from, z.available_until) = 'open'
       and (mine.staff or public.section_visible_to_viewer(z.section_id, mine.gender))
     order by z.home_pinned_at desc
     limit 3
  )
  select z.id, z.title, z.section_id, s.title,
         coalesce(qc.cnt, 0),
         case when st.done > 0 then 'done' else 'none' end,
         case when st.best is not null and coalesce(qc.total, 0) > 0
              then round(st.best * 100.0 / qc.total)::int end
    from pinned z
    join public.sections s on s.id = z.section_id
    left join lateral (
      select count(*)::int as cnt, coalesce(sum(q.points), 0)::int as total
        from public.quiz_questions q where q.quiz_id = z.id
    ) qc on true
    left join lateral (
      -- A written answer awaiting grading is done, without a percentage yet.
      select count(*) as done, max(a.score) as best
        from public.quiz_attempts a
       where a.quiz_id = z.id and a.user_id = auth.uid() and a.submitted_at is not null
    ) st on true
   order by z.home_pinned_at desc;
$$;
revoke all on function public.get_home_quizzes() from public, anon;
grant execute on function public.get_home_quizzes() to authenticated;
