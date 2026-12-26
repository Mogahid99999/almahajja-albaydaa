-- 0201 — which version of the app each account runs (owner, 2026-12-27), for its page in the dashboard.
--
-- One small row per account and platform, written by the app when what it runs has CHANGED (a store
-- version or one of our own updates), not at every open: about one write per phone per release.
-- Operational data: nothing is kept of the versions before, and the row goes with the account.
-- Size: ~110 bytes with its index × accounts that open a build able to tell (15 k today → under 2 MB).
-- Down: drop function public.app_here(smallint, text, integer, timestamptz, integer), public.admin_user_apps(uuid); drop table public.user_apps;

create table if not exists public.user_apps (
  user_id uuid        not null references auth.users (id) on delete cascade,
  pf      smallint    not null check (pf in (1, 2)),              -- 1 Android, 2 iPhone
  app     text        not null check (app ~ '^\d{1,3}(\.\d{1,3}){1,3}$'),
  build   integer     check (build between 0 and 1000000),
  os      smallint    check (os between 0 and 200),
  upd     timestamptz,                                            -- when our update he runs was made; null = as the store gave it
  at      timestamptz not null default now(),                     -- since when he runs it
  primary key (user_id, pf)
);
alter table public.user_apps enable row level security;
-- No policy: only the two functions below touch it.
revoke all on table public.user_apps from public, anon, authenticated;

create or replace function public.app_here(p_pf smallint, p_app text, p_build integer, p_upd timestamptz, p_os integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_upd > now() + interval '1 day' then p_upd := null; end if;
  insert into public.user_apps as u (user_id, pf, app, build, os, upd)
  values (auth.uid(), p_pf, p_app, p_build, p_os::smallint, p_upd)
  on conflict (user_id, pf) do update
     set app = excluded.app, build = excluded.build, os = excluded.os, upd = excluded.upd, at = now()
   where (u.app, u.build, u.os, u.upd) is distinct from (excluded.app, excluded.build, excluded.os, excluded.upd);
end;
$$;

create or replace function public.admin_user_apps(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pf', pf, 'app', app, 'build', build, 'os', os, 'upd', upd, 'at', at) order by at desc)
                     from public.user_apps where user_id = p_user), '[]'::jsonb);
end;
$$;

revoke all on function public.app_here(smallint, text, integer, timestamptz, integer), public.admin_user_apps(uuid) from public, anon;
grant execute on function public.app_here(smallint, text, integer, timestamptz, integer), public.admin_user_apps(uuid) to authenticated;
