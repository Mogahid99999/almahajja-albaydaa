-- Undoes 0195_tasmee_ai. The functions go; the tables are RENAMED, not dropped: the reports and
-- figures collected are kept (owner: nothing is deleted). Phones that ask then get an error and
-- go on with the settings they last had; one that never had any shows no smart تسميع.
drop function if exists public.tasmee_open(), public.tasmee_touch(jsonb), public.tasmee_report(jsonb), public.admin_tasmee_config(), public.admin_tasmee_config_set(jsonb, bigint),
  public.admin_tasmee_usage(jsonb), public.admin_tasmee_quality(jsonb), public.admin_tasmee_reports(jsonb), public.admin_tasmee_one(bigint), public.admin_tasmee_mark(bigint, text, text),
  public.tasmee_config_ok(jsonb), public.tasmee_int(jsonb, integer);
alter table if exists public.tasmee_config     rename to zz_tasmee_config_0195;
alter table if exists public.tasmee_days       rename to zz_tasmee_days_0195;
alter table if exists public.tasmee_touch_last rename to zz_tasmee_touch_last_0195;
alter table if exists public.tasmee_reports    rename to zz_tasmee_reports_0195;
-- Their indexes too, so that 0195 can be applied again beside them.
do $$
declare i record;
begin
  for i in select c.relname from pg_index x join pg_class c on c.oid = x.indexrelid join pg_class t on t.oid = x.indrelid
            where t.relnamespace = 'public'::regnamespace and t.relname like 'zz\_tasmee\_%\_0195' and c.relname not like 'zz\_%' loop
    execute format('alter index public.%I rename to %I', i.relname, 'zz_' || i.relname);
  end loop;
end $$;
