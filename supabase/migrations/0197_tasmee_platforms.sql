-- =============================================================================
-- 0197_tasmee_platforms.sql
-- The smart tasmee closed on one system and open on the other: «off» in the settings holds
-- 'android' and/or 'ios'. tasmee_open() already passes it to the phones, which obey it.
-- Append-only, idempotent. Rollback: supabase/rollbacks/0197_tasmee_platforms.down.sql.
-- =============================================================================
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
  -- Missing: a setting saved before 0197, open on both.
  if p ? 'off' and (jsonb_typeof(p->'off') <> 'array' or exists (select 1 from jsonb_array_elements(p->'off') s where s not in ('"android"'::jsonb, '"ios"'::jsonb))) then
    raise exception 'قيمة غير صحيحة: off' using errcode = '22023'; end if;
  o := o || jsonb_build_object('off', (select coalesce(jsonb_agg(distinct s), '[]'::jsonb) from jsonb_array_elements(coalesce(p->'off', '[]'::jsonb)) s));
  if jsonb_typeof(p->'texts') is distinct from 'object'
     or exists (select 1 from jsonb_each(p->'texts') t where t.key not in ('title', 'body', 'thanks', 'ready', 'stop') or jsonb_typeof(t.value) <> 'string' or length(t.value #>> '{}') > 400) then raise exception 'النص أطول من ٤٠٠ حرف' using errcode = '22023'; end if;
  return o || jsonb_build_object('skip', p->'skip', 'models', p->'models', 'texts', p->'texts');
end;
$$;
revoke all on function public.tasmee_config_ok(jsonb) from public, anon, authenticated;
