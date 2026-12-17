/**
 * Reading and writing the student's facts. A change and its «to be sent» mark
 * are one transaction, so neither is lost without the other.
 */
import { EMPTY_SETUP, type CycleDoc, type DateDoc, type HifzEvent, type HifzSetup, type WirdDoc } from '../engine/events';
import { KEEP_DAYS, UPGRADES } from './schema';
import type { Db, Value } from './types';

export type DocKind =
  | 'wird' | 'cycle' | 'date' | 'goal' | 'ease'
  | 'note' | 'stumble' | 'similar' | 'challenge' | 'prefs'
  /** Days the mushaf was read (a month, a phone); weekdays of the plan from a day on. */
  | 'read' | 'week'
  /** A live recitation with the companion, as its summary was saved (pair/summary.ts). */
  | 'pair';
/** Replaced whole; `body: null` means deleted. The key is fixed (note: the ayah's number). */
export type Doc = { kind: DocKind; key: string; body: unknown; edited_at: number };
/** What one action of the student writes. */
export type Change = { events?: HifzEvent[]; docs?: Omit<Doc, 'edited_at'>[] };

export async function prepare(db: Db): Promise<void> {
  await db.exec('pragma journal_mode = wal; pragma synchronous = full;');
  const at = (await db.all<{ user_version: number }>('pragma user_version'))[0].user_version;
  if (at > UPGRADES.length) throw new Error(`hifz: database version ${at} is newer than this app`);
  for (let v = at; v < UPGRADES.length; v++)
    await db.tx(async (t) => {
      await t.exec(UPGRADES[v]);
      await t.exec(`pragma user_version = ${v + 1}`);
    });
}

export type EventRow = { id: string; day: number; body: string; edited_at: number; deleted: number };
export const eventOf = (r: EventRow): HifzEvent => ({
  ...(JSON.parse(r.body) as Omit<HifzEvent, 'id' | 'day' | 'edited_at'>),
  id: r.id,
  day: r.day,
  edited_at: r.edited_at,
  ...(r.deleted ? { deleted: true } : {}),
});
export const eventBody = (e: HifzEvent): string => {
  const { id: _id, day: _day, edited_at: _at, deleted: _d, ...body } = e;
  return JSON.stringify(body);
};
export type DocRow = { kind: DocKind; key: string; body: string | null; edited_at: number };
export const docOf = (r: DocRow): Doc => ({ ...r, body: r.body === null ? null : JSON.parse(r.body) });

export const readEvents = async (db: Db): Promise<HifzEvent[]> =>
  (await db.all<EventRow>('select id, day, body, edited_at, deleted from events')).map(eventOf);
export const readDocs = async (db: Db): Promise<Doc[]> =>
  (await db.all<DocRow>('select kind, key, body, edited_at from docs')).map(docOf);

export async function writeEvent(db: Db, e: HifzEvent, dirty: boolean): Promise<void> {
  await db.run(
    `insert into events (id, day, body, edited_at, deleted, dirty) values (?, ?, ?, ?, ?, ?)
     on conflict (id) do update set day = excluded.day, body = excluded.body,
       edited_at = excluded.edited_at, deleted = excluded.deleted, dirty = excluded.dirty`,
    [e.id, e.day, eventBody(e), e.edited_at, e.deleted ? 1 : 0, dirty ? 1 : 0],
  );
}
export async function writeDoc(db: Db, d: Doc, dirty: boolean): Promise<void> {
  await db.run(
    `insert into docs (kind, key, body, edited_at, dirty) values (?, ?, ?, ?, ?)
     on conflict (kind, key) do update set body = excluded.body, edited_at = excluded.edited_at, dirty = excluded.dirty`,
    [d.kind, d.key, d.body === null ? null : JSON.stringify(d.body), d.edited_at, dirty ? 1 : 0],
  );
}

/** An edit is always newer than what it was made over, whatever the phone's clock says. */
const after = (now: number, was: { edited_at: number } | undefined): number => (was ? Math.max(now, was.edited_at + 1) : now);

/** Write one action. Answers what was really written, and the change that takes it back. */
export async function commit(db: Db, c: Change, now: number): Promise<{ written: { events: HifzEvent[]; docs: Doc[] }; undo: Change }> {
  let events: HifzEvent[] = [];
  let docs: Doc[] = [];
  const undo: Required<Change> = { events: [], docs: [] };
  await db.tx(async (t) => {
    [events, docs, undo.events, undo.docs] = [[], [], [], []];
    for (const x of c.events ?? []) {
      const [was] = await t.all<EventRow>('select id, day, body, edited_at, deleted from events where id = ?', [x.id]);
      const e = { ...x, edited_at: after(now, was) };
      events.push(e);
      undo.events.push(was ? eventOf(was) : { ...e, deleted: true });
      await writeEvent(t, e, true);
    }
    for (const x of c.docs ?? []) {
      const [was] = await t.all<DocRow>('select kind, key, body, edited_at from docs where kind = ? and key = ?', [x.kind, x.key]);
      const d = { ...x, edited_at: after(now, was) };
      docs.push(d);
      undo.docs.push({ kind: d.kind, key: d.key, body: was ? docOf(was).body : null });
      await writeDoc(t, d, true);
    }
  });
  return { written: { events, docs }, undo };
}

/** The documents the state is worked out with. */
export function setupOf(docs: Iterable<Doc>): HifzSetup {
  const out: HifzSetup = { ...EMPTY_SETUP, cycles: {}, dates: {} };
  for (const d of docs) {
    if (d.body === null) continue;
    if (d.kind === 'wird') out.wird = d.body as WirdDoc;
    else if (d.kind === 'cycle') out.cycles[d.key] = d.body as CycleDoc;
    else if (d.kind === 'date') out.dates[d.key] = d.body as DateDoc;
    else if (d.kind === 'ease') out.ease = (d.body as { until: number }).until;
  }
  return out;
}

// ── The session under way ──
export async function readSession<T>(db: Db): Promise<T | null> {
  const [r] = await db.all<{ body: string }>('select body from session');
  return r ? (JSON.parse(r.body) as T) : null;
}
export const writeSession = (db: Db, body: unknown, now: number): Promise<void> =>
  body === null
    ? db.run('delete from session')
    : db.run('insert into session (one, body, at) values (1, ?, ?) on conflict (one) do update set body = excluded.body, at = excluded.at', [JSON.stringify(body), now]);

// ── The day ──
/** What the day's portion was when first shown, and what was put off for the day. */
export type DayRow = { items: { key: string; segs: [number, number][]; w: number }[]; skip: string[] };
export async function readDay(db: Db, day: number): Promise<DayRow | null> {
  const [r] = await db.all<{ body: string }>('select body from days where day = ?', [day]);
  return r ? (JSON.parse(r.body) as DayRow) : null;
}
export const writeDay = (db: Db, day: number, row: DayRow): Promise<void> =>
  db.run('insert into days (day, body) values (?, ?) on conflict (day) do update set body = excluded.body', [day, JSON.stringify(row)]);

// ── Small values ──
export async function readMeta(db: Db, k: string): Promise<string | null> {
  return (await db.all<{ v: string }>('select v from meta where k = ?', [k]))[0]?.v ?? null;
}
export const writeMeta = (db: Db, k: string, v: string): Promise<void> =>
  db.run('insert into meta (k, v) values (?, ?) on conflict (k) do update set v = excluded.v', [k, v]);

/** Drop what is kept for a time only. Never events or documents. */
export async function tidy(db: Db, today: number, now: number): Promise<void> {
  const args: [string, Value[]][] = [
    ['delete from days where day < ?', [today - KEEP_DAYS.days]],
    ['delete from conflicts where at < ?', [now - KEEP_DAYS.conflicts * 864e5]],
  ];
  for (const [sql, a] of args) await db.run(sql, a);
}

/**
 * What was done before the phone had an account (first launch without a
 * connection), or as a guest, joins the account's file. What the account already
 * set up stays, here and, being marked as older than anything (0), on the server.
 */
export async function moveAll(from: Db, to: Db): Promise<void> {
  const [events, docs, session, exam] = [await readEvents(from), await readDocs(from), await readSession(from), await readMeta(from, 'exam')];
  const recs = await from.all<Record<string, Value>>('select * from recordings');
  if (!events.length && !docs.length && !session && !exam && !recs.length) return;
  const days = await from.all<{ day: number; body: string }>('select day, body from days');
  const mine = new Set((await readDocs(to)).map((d) => `${d.kind}:${d.key}`));
  await to.tx(async (t) => {
    for (const e of events) await writeEvent(t, e, true);
    for (const d of docs) if (!mine.has(`${d.kind}:${d.key}`)) await writeDoc(t, { ...d, edited_at: 0 }, true);
    for (const r of days) await t.run('insert or ignore into days (day, body) values (?, ?)', [r.day, r.body]);
    for (const r of recs) await t.run(`insert or ignore into recordings (${Object.keys(r).join(', ')}) values (${Object.keys(r).map(() => '?').join(', ')})`, Object.values(r));
    if (exam) await t.run('insert or ignore into meta (k, v) values (?, ?)', ['exam', exam]);
    if (session) await t.run('insert or ignore into session (one, body, at) values (1, ?, ?)', [JSON.stringify(session), Date.now()]);
  });
  // Only once the copy is safely written.
  await from.exec('delete from events; delete from docs; delete from session; delete from days; delete from recordings; delete from meta where k = \'exam\';');
}
