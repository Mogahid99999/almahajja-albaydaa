-- Reports from the testers' build of the listening (tasmee) feature.
-- STAGING ONLY, and not a migration: production never has this table, and store builds never
-- write to it (the client sends only when built with EXPO_PUBLIC_TASMEE_REPORT=1).
--
-- Class: operational rows. Retention: none is automated; the table is emptied when a round of
-- testing ends (`truncate public.tasmee_test_reports`), and dropped when testing is over.
-- Size: a take is 5–60 KB as sent (jsonb is stored compressed); 30 testers × 30 takes ≈ 30 MB
-- at the most, estimated, against 38 MB used of the 500 MB plan (measured 2026-12-24).

create table if not exists public.tasmee_test_reports (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),          -- when it reached the server
  user_id    uuid        not null default auth.uid(),     -- the tester's session (guests too)
  kind       smallint    not null check (kind between 1 and 4), -- 1 take · 2 listening refused or failed · 3 error in the app · 4 the system ended the app
  happened   timestamptz not null,                        -- when it happened on the phone
  device     jsonb       not null,
  body       jsonb       not null,
  constraint tasmee_test_reports_small check (octet_length(body::text) <= 1500000 and octet_length(device::text) <= 4000)
);

alter table public.tasmee_test_reports enable row level security;

-- A tester writes his own rows and reads nothing; they are read with the service role only.
drop policy if exists tasmee_test_reports_write on public.tasmee_test_reports;
create policy tasmee_test_reports_write on public.tasmee_test_reports
  for insert to authenticated with check (user_id = (select auth.uid()));

revoke all on public.tasmee_test_reports from anon, authenticated;
grant insert on public.tasmee_test_reports to authenticated;
