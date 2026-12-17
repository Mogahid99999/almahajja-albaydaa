-- Rollback of 0188_hifz_core.sql (before any later Hifz migration). Run by hand.
-- Stops the exchange. The three tables hold what students did: they are KEPT.
-- Phones go on working from their own copy, and send again when it is back.

create or replace function public.hifz_open()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'enabled', f.on_,
    'social',  f.on_ and public.hifz_flag_for_caller('hifz_social_enabled'),
    'pair',    f.on_ and public.hifz_flag_for_caller('hifz_pair_enabled'))
    from (select public.hifz_flag_for_caller('hifz_enabled') as on_) f;
$$;
revoke all on function public.hifz_open() from public, anon;
grant execute on function public.hifz_open() to authenticated, service_role;

drop function if exists public.hifz_sync(jsonb);
drop function if exists public.hifz_event_json(public.hifz_events);
drop function if exists public.hifz_doc_json(public.hifz_docs);
drop function if exists public.hifz_to_ranges(jsonb);
drop function if exists public.hifz_from_ranges(int4multirange);
drop function if exists public.hifz_kinds();
