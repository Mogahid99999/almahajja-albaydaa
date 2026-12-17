/**
 * The phone's side of the exchange with the server (TRD 6.1): what is to be
 * sent, and taking in the answer. Each is one transaction, so being cut off
 * anywhere loses nothing: what was not answered for is sent again, and the
 * server knows it by its id.
 */
import type { HifzEvent } from '../engine/events';
import { docOf, eventBody, eventOf, readMeta, writeDoc, writeEvent, writeMeta, type Doc, type DocKind, type DocRow, type EventRow } from './store';
import type { Db } from './types';

export type SentEvent = { id: string; day: number; at: number; /** The server's number of it; `base` when sent: of what it was made over. */ rev?: number; base?: number; deleted: boolean; body: Record<string, unknown> };
export type SentDoc = { kind: DocKind; key: string; at: number; rev?: number; base?: number; body: unknown };
export type Batch = { rev: number; /** The phone's clock as it was sent. */ now: number; events: SentEvent[]; docs: SentDoc[] };
export type Reply = {
  /** The server's clock. */
  now: number;
  rev: number;
  more: boolean;
  /** The server lost changes this phone knows of: send everything again. */
  reset: boolean;
  ok: [name: string, at: number, rev: number][];
  no: [name: string, why: 'bad' | 'later'][];
  events: SentEvent[];
  docs: SentDoc[];
};
export const MAX_EVENTS = 200;
export const MAX_DOCS = 100;

/** What goes out next. Marked as sent first: from here on the server may have it. */
export async function takeBatch(db: Db, now: number): Promise<Batch> {
  const out: Batch = { rev: 0, now, events: [], docs: [] };
  await db.tx(async (t) => {
    out.rev = Number((await readMeta(t, 'rev')) ?? 0);
    await t.run('update events set dirty = 0 where dirty = 1 and deleted = 1 and sent = 0');
    await t.run('update docs set dirty = 0 where dirty = 1 and body is null and sent = 0');
    // Written while the phone's clock was ahead: it must not beat what comes after it.
    await t.run('update events set edited_at = ? where dirty = 1 and edited_at > ?', [now, now]);
    await t.run('update docs set edited_at = ? where dirty = 1 and edited_at > ?', [now, now]);
    const events = await t.all<EventRow & { rev: number }>(`select id, day, body, edited_at, deleted, rev from events where dirty = 1 order by id limit ${MAX_EVENTS}`);
    const docs = await t.all<DocRow & { rev: number }>(`select kind, key, body, edited_at, rev from docs where dirty = 1 order by kind, key limit ${MAX_DOCS}`);
    for (const e of events) await t.run('update events set sent = 1 where id = ?', [e.id]);
    for (const d of docs) await t.run('update docs set sent = 1 where kind = ? and key = ?', [d.kind, d.key]);
    out.events = events.map((e) => ({ id: e.id, day: e.day, at: e.edited_at, base: e.rev, deleted: !!e.deleted, body: JSON.parse(e.body) }));
    out.docs = docs.map((d) => ({ kind: d.kind, key: d.key, at: d.edited_at, base: d.rev, body: d.body === null ? null : JSON.parse(d.body) }));
  });
  return out;
}

/** The same text for the same content, whatever the order of its keys. */
const plain = (x: unknown): string =>
  JSON.stringify(x, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
/** Not worth keeping a copy of when another phone's is newer. */
const NO_COPY: readonly DocKind[] = ['prefs', 'stumble', 'ease'];

/** Take in the answer. Says what is different now, for the state in memory. */
export async function applyReply(db: Db, sent: Batch, r: Reply, now: number): Promise<{ events: HifzEvent[]; docs: Doc[] }> {
  let out: { events: HifzEvent[]; docs: Doc[] } = { events: [], docs: [] };
  await db.tx(async (t) => {
    out = { events: [], docs: [] };
    // Times are kept by this phone's clock, so that an edit made here next is measured against them fairly.
    const here = (at: number) => (at ? Math.max(1, at - (r.now - sent.now)) : 0);
    const sentAt = new Map<string, number>([...sent.events.map((e) => [e.id, e.at] as const), ...sent.docs.map((d) => [`${d.kind}:${d.key}`, d.at] as const)]);
    // Only what is still as it was sent: it may have been changed again meanwhile.
    const mark = async (name: string, set: string, args: number[]) => {
      const at = sentAt.get(name);
      if (at === undefined) return;
      const i = name.indexOf(':');
      if (i < 0) await t.run(`update events set ${set} where id = ? and edited_at = ?`, [...args, name, at]);
      else await t.run(`update docs set ${set} where kind = ? and key = ? and edited_at = ?`, [...args, name.slice(0, i), name.slice(i + 1), at]);
    };
    const numbered = (name: string, rev: number) => {
      const i = name.indexOf(':');
      return i < 0
        ? t.run('update events set rev = ? where id = ?', [rev, name])
        : t.run('update docs set rev = ? where kind = ? and key = ?', [rev, name.slice(0, i), name.slice(i + 1)]);
    };
    for (const [name] of r.no) await mark(name, 'dirty = 2', []);
    for (const [name, at, rev] of r.ok) {
      // First for all of them: changed again meanwhile, it was changed over this one.
      await numbered(name, rev);
      await mark(name, 'dirty = 0, edited_at = ?', [here(at)]);
    }

    const keepCopy = (what: string, key: string, body: string) => t.run('insert into conflicts (what, key, body, at) values (?, ?, ?, ?)', [what, key, body, now]);
    for (const e of r.events) {
      const [was] = await t.all<EventRow & { dirty: number }>('select id, day, body, edited_at, deleted, dirty from events where id = ?', [e.id]);
      // Changed here and not sent yet: that is settled when it is sent.
      if (was?.dirty && sentAt.get(e.id) !== was.edited_at) continue;
      const next = { ...e.body, id: e.id, day: e.day, edited_at: here(e.at), ...(e.deleted ? { deleted: true } : {}) } as HifzEvent;
      const old = was && eventOf(was);
      const same = !!old && plain({ ...old, edited_at: 0 }) === plain({ ...next, edited_at: 0 });
      if (old && !same && was.dirty) await keepCopy('event', e.id, eventBody(old));
      await writeEvent(t, next, false);
      await t.run('update events set sent = 1, rev = ? where id = ?', [e.rev ?? 0, e.id]);
      if (!same) out.events.push(next);
    }
    for (const d of r.docs) {
      const [was] = await t.all<DocRow & { dirty: number }>('select kind, key, body, edited_at, dirty from docs where kind = ? and key = ?', [d.kind, d.key]);
      if (was?.dirty && sentAt.get(`${d.kind}:${d.key}`) !== was.edited_at) continue;
      const next: Doc = { kind: d.kind, key: d.key, body: d.body ?? null, edited_at: here(d.at) };
      const old = was && docOf(was);
      const same = !!old && plain(old.body) === plain(next.body);
      if (old && !same && was.body !== null && !NO_COPY.includes(d.kind)) await keepCopy(d.kind, d.key, was.body);
      await writeDoc(t, next, false);
      await t.run('update docs set sent = 1, rev = ? where kind = ? and key = ?', [d.rev ?? 0, d.kind, d.key]);
      if (!same) out.docs.push(next);
    }
    if (r.reset) {
      await t.run('update events set dirty = 1, rev = 0 where sent = 1');
      await t.run('update docs set dirty = 1, rev = 0 where sent = 1');
    }
    await writeMeta(t, 'rev', String(r.rev));
    await writeMeta(t, 'synced', String(now));
  });
  return out;
}

export type SyncFacts = { /** Waiting to be sent. */ pending: number; refused: number; rev: number | null; last: number | null };
export async function syncFacts(db: Db): Promise<SyncFacts> {
  const [n] = await db.all<{ p: number; r: number }>(
    `select coalesce(sum(dirty = 1), 0) p, coalesce(sum(dirty = 2), 0) r from (
       select dirty from events where dirty > 0 and not (deleted = 1 and sent = 0)
       union all select dirty from docs where dirty > 0 and not (body is null and sent = 0))`,
  );
  const [rev, last] = [await readMeta(db, 'rev'), await readMeta(db, 'synced')];
  return { pending: n.p, refused: n.r, rev: rev === null ? null : Number(rev), last: last === null ? null : Number(last) };
}
/** Once a day what was refused is tried again: a limit has passed, a date has come, or the app is newer. */
export async function retryRefused(db: Db, day: number): Promise<void> {
  if ((await readMeta(db, 'retried')) === String(day)) return;
  await db.run('update events set dirty = 1 where dirty = 2');
  await db.run('update docs set dirty = 1 where dirty = 2');
  await writeMeta(db, 'retried', String(day));
}

/** A note of this phone that another phone's newer one took the place of. */
export type OldNote = { id: number; g: number; body: unknown; at: number };
export const oldNotes = async (db: Db): Promise<OldNote[]> =>
  (await db.all<{ id: number; key: string; body: string; at: number }>("select id, key, body, at from conflicts where what = 'note' order by id desc limit 20")).map((r) => ({ id: r.id, g: Number(r.key), body: JSON.parse(r.body), at: r.at }));
export const dropCopy = (db: Db, id: number): Promise<void> => db.run('delete from conflicts where id = ?', [id]);
