/**
 * The phone's own database (TRD 4.2): everything the student does alone is
 * written here first. One file per account. Upgrades are numbered and only ever
 * added: step N takes version N to N+1 (pragma user_version).
 *
 * What each table holds and for how long:
 *   events, docs   the student's own facts: kept, deleted only by the student
 *   days           the day's portion as it was first shown: 400 days
 *   session        the session under way: one row, gone when it ends
 *   shared_out     actions towards a companion, until sent or expired
 *   conflicts      a copy of mine replaced by another phone's newer one: 30 days
 *   recordings     about files on this phone only; never sent
 *   recitations    downloaded recitation files; can be downloaded again
 *   meta           small values (last server revision, clock difference)
 */
export const UPGRADES: readonly string[] = [
  `
  create table events (
    id text primary key,
    day integer not null,
    body text not null,
    edited_at integer not null,
    deleted integer not null default 0,
    dirty integer not null default 1
  ) without rowid;
  create index events_dirty on events (id) where dirty = 1;

  create table docs (
    kind text not null,
    key text not null,
    body text,
    edited_at integer not null,
    dirty integer not null default 1,
    primary key (kind, key)
  ) without rowid;
  create index docs_dirty on docs (kind, key) where dirty = 1;

  create table days (
    day integer primary key,
    body text not null,
    dirty integer not null default 0
  );
  create table session (
    one integer primary key check (one = 1),
    body text not null,
    at integer not null
  );
  create table shared_out (
    id text primary key,
    kind text not null,
    body text not null,
    expires_at integer not null,
    created_at integer not null
  ) without rowid;
  create table conflicts (
    id integer primary key,
    what text not null,
    key text not null,
    body text not null,
    at integer not null
  );
  create table recordings (
    id text primary key,
    event_id text,
    a integer not null,
    b integer not null,
    day integer not null,
    seconds real not null,
    bytes integer not null,
    name text not null,
    uri text not null,
    state text not null,
    created_at integer not null
  ) without rowid;
  create index recordings_event on recordings (event_id);
  create table recitations (
    reciter integer not null,
    sura integer not null,
    bytes integer not null,
    version integer not null,
    state text not null,
    at integer not null,
    primary key (reciter, sura)
  ) without rowid;
  create table meta (k text primary key, v text not null) without rowid;
  `,
  // sent: the server may have it; what was made and deleted before that is never sent.
  // rev: the server's number of the version this one was made over.
  `
  alter table events add column sent integer not null default 0;
  alter table events add column rev integer not null default 0;
  alter table docs add column sent integer not null default 0;
  alter table docs add column rev integer not null default 0;
  `,
];
/** `dirty` in events and docs: 0 sent · 1 to be sent · 2 refused, tried again the next day. */

/** Dropped from the tables that keep things for a time only. */
export const KEEP_DAYS = { days: 400, conflicts: 30 } as const;
