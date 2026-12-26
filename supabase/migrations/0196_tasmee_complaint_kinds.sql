-- =============================================================================
-- 0196_tasmee_complaint_kinds.sql
-- «أخبرنا بخطأ التطبيق»: more kinds of complaint about the smart tasmee.
--   right  the word was read right          missed  a mistake the app did not notice
--   stop   it stopped him and he was right  note    a note (vowel, letter, madd) is wrong
--   slow   words appear late                deaf    it did not hear or follow him
--   early  words shown before he read them  voice   the app's own voice: when or what it said
--   crash  the app froze or closed          other   written by him
-- Append-only, idempotent. Rollback: supabase/rollbacks/0196_tasmee_complaint_kinds.down.sql.
-- =============================================================================
-- By what it checks, not by its name: the name differs where 0195 was applied twice.
do $$
declare c text;
begin
  for c in select k.conname from pg_constraint k join pg_attribute t on t.attrelid = k.conrelid and k.conkey = array[t.attnum]
            where k.conrelid = 'public.tasmee_reports'::regclass and k.contype = 'c' and t.attname = 'why' loop
    execute format('alter table public.tasmee_reports drop constraint %I', c);
  end loop;
end $$;
alter table public.tasmee_reports add constraint tasmee_reports_why_check check (why in ('right', 'missed', 'stop', 'note', 'slow', 'deaf', 'early', 'voice', 'crash', 'other'));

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
          case when p->>'why' in ('right', 'missed', 'stop', 'note', 'slow', 'deaf', 'early', 'voice', 'crash', 'other') then p->>'why' end,
          case when p ? 'g' then public.tasmee_int(p->'g', 6235) end, case when p ? 'w' then public.tasmee_int(p->'w', 200) end,
          left(p->>'word', 60), case when jsonb_typeof(p->'x') = 'object' then p->'x' else '{}'::jsonb end)
  on conflict (cid) do nothing;
  return true;
end;
$$;
