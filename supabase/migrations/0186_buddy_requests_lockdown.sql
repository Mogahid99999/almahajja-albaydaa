-- =============================================================================
-- 0186_buddy_requests_lockdown.sql
-- المَحجّة البَيْضَاء — رفيق الدراسة: close two holes. Independent of the Hifz
-- module; ships on its own.
--
-- 1. Guests: 0093 copied pre-0088 bodies of send_buddy_request and
--    respond_buddy_request, so the guest check 0088 had restored was lost. It
--    returns here as public.is_guest() (0125), which reads the account and not
--    a possibly stale token. A guest cannot be invited either.
-- 2. Direct writes: `authenticated` could INSERT and UPDATE buddy_requests, and
--    the update policy let a sender accept their own pending invitation, past
--    the other person's consent and the same-gender rule. The app only reads
--    this table; every write goes through the SECURITY DEFINER functions, so
--    the write privileges and their policies go.
--
-- Function bodies are 0093's (verified equal to the live ones) plus the lines
-- above. No row is changed or removed.
-- Rollback: supabase/rollbacks/0186_buddy_requests_lockdown.down.sql
-- After applying: run `node scripts/security-check.mjs`.
-- =============================================================================

revoke insert, update, delete, truncate, references, trigger
  on public.buddy_requests from anon, authenticated;
revoke select on public.buddy_requests from anon;

drop policy if exists buddy_requests_insert on public.buddy_requests;
drop policy if exists buddy_requests_update on public.buddy_requests;

create or replace function public.send_buddy_request(p_to_user_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me        uuid := auth.uid();
  v_my_gender text;
  v_to_gender text;
  v_my_name   text;
  v_pref      boolean;
begin
  if v_me is null or p_to_user_id is null or p_to_user_id = v_me then
    raise exception 'طلب غير صالح';
  end if;
  if public.is_guest() then
    raise exception 'يلزم إنشاء حساب لاستخدام رفيق الدرب';
  end if;

  select gender into v_my_gender from public.profiles where id = v_me;
  select gender into v_to_gender from public.profiles where id = p_to_user_id;
  if v_my_gender is null or v_to_gender is null or v_my_gender <> v_to_gender
     or exists (select 1 from auth.users u where u.id = p_to_user_id and u.is_anonymous) then
    raise exception 'لا يمكن إرسال هذه الدعوة';
  end if;

  if public.buddy_count(v_me) >= 3 then
    raise exception 'لديك ٣ رفقاء بالفعل';
  end if;
  if public.buddy_count(p_to_user_id) >= 3 then
    raise exception 'لدى هذا الطالب ٣ رفقاء بالفعل';
  end if;

  if exists (
    select 1 from public.buddy_requests
     where status = 'accepted'
       and ((from_user_id = v_me and to_user_id = p_to_user_id)
         or (from_user_id = p_to_user_id and to_user_id = v_me))
  ) then
    raise exception 'هذا الطالب رفيقك بالفعل';
  end if;

  if exists (
    select 1 from public.buddy_requests
     where status = 'pending'
       and ((from_user_id = v_me and to_user_id = p_to_user_id)
         or (from_user_id = p_to_user_id and to_user_id = v_me))
  ) then
    raise exception 'توجد دعوة قيد الانتظار بالفعل';
  end if;

  insert into public.buddy_requests (from_user_id, to_user_id)
  values (v_me, p_to_user_id)
  on conflict (from_user_id, to_user_id) do update set
    status       = 'pending',
    created_at   = now(),
    responded_at = null;

  -- Notify the invitee (best-effort — never fail the invite on a notif hiccup).
  begin
    select enabled into v_pref from public.notification_prefs
     where user_id = p_to_user_id and type = 'buddy_request';
    if coalesce(v_pref, true) then
      select coalesce(display_name, 'طالب علم') into v_my_name
        from public.profiles where id = v_me;
      insert into public.notifications (user_id, type, title, body, data)
      values (
        p_to_user_id,
        'buddy_request',
        case when v_my_gender = 'female'
          then 'دعتك ' || v_my_name || ' لتكون رفيقتك في طلب العلم'
          else 'دعاك ' || v_my_name || ' ليكون رفيقك في طلب العلم' end,
        '',
        jsonb_build_object('route', '/(student)/buddy-requests')
      );
    end if;
  exception when others then
    null;  -- a nudge must never break the invitation
  end;
end;
$$;
grant execute on function public.send_buddy_request(uuid) to authenticated;

create or replace function public.respond_buddy_request(p_request_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me        uuid := auth.uid();
  r           public.buddy_requests%rowtype;
  v_my_name   text;
  v_my_gender text;
  v_pref      boolean;
begin
  if public.is_guest() then
    raise exception 'يلزم إنشاء حساب لاستخدام رفيق الدرب';
  end if;

  select * into r from public.buddy_requests
   where id = p_request_id and to_user_id = v_me and status = 'pending'
   for update;
  if not found then
    raise exception 'الدعوة لم تعد متاحة';
  end if;

  if p_accept then
    -- The row may predate 0186, when a client could write it directly: check
    -- again that it is a pair send_buddy_request would have allowed.
    if not exists (
      select 1
        from public.profiles me
        join public.profiles other on other.gender = me.gender
        join auth.users u on u.id = other.id
       where me.id = v_me and other.id = r.from_user_id
         and not coalesce(u.is_anonymous, false)
    ) then
      raise exception 'الدعوة لم تعد متاحة';
    end if;
    if public.buddy_count(v_me) >= 3 then
      raise exception 'لديك ٣ رفقاء بالفعل';
    end if;
    if public.buddy_count(r.from_user_id) >= 3 then
      raise exception 'لدى الطرف الآخر ٣ رفقاء بالفعل';
    end if;
    update public.buddy_requests
       set status = 'accepted', responded_at = now()
     where id = p_request_id;

    -- Tell the sender their invitation was accepted (best-effort).
    begin
      select enabled into v_pref from public.notification_prefs
       where user_id = r.from_user_id and type = 'buddy_request';
      if coalesce(v_pref, true) then
        select coalesce(display_name, 'طالب علم'), gender
          into v_my_name, v_my_gender
          from public.profiles where id = v_me;
        insert into public.notifications (user_id, type, title, body, data)
        values (
          r.from_user_id,
          'buddy_request',
          case when v_my_gender = 'female'
            then 'قبِلت ' || v_my_name || ' دعوتك، وصارت رفيقتك في طلب العلم'
            else 'قبِل ' || v_my_name || ' دعوتك، وصار رفيقك في طلب العلم' end,
          '',
          jsonb_build_object('route', '/(student)/buddy-requests')
        );
      end if;
    exception when others then
      null;
    end;
  else
    update public.buddy_requests
       set status = 'declined', responded_at = now()
     where id = p_request_id;
  end if;
end;
$$;
grant execute on function public.respond_buddy_request(uuid, boolean) to authenticated;
