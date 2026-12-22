/** @jest-environment node */
/** The real SQL, on the SQLite that comes with Node. */
import { DatabaseSync } from 'node:sqlite';

import type { HifzEvent } from '../../engine/events';
import { UPGRADES } from '../schema';
import { commit, prepare, readDay, readDocs, readEvents, readSession, setupOf, tidy, writeDay, writeSession } from '../store';
import type { Db, Value } from '../types';

function nodeDb(raw = new DatabaseSync(':memory:')): Db & { raw: DatabaseSync } {
  const db: Db & { raw: DatabaseSync } = {
    raw,
    exec: async (sql) => void raw.exec(sql),
    run: async (sql, args: Value[] = []) => void raw.prepare(sql).run(...args),
    all: async <T,>(sql: string, args: Value[] = []) => raw.prepare(sql).all(...args) as T[],
    tx: async (work) => {
      raw.exec('begin');
      try {
        await work(db);
        raw.exec('commit');
      } catch (e) {
        raw.exec('rollback');
        throw e;
      }
    },
    close: async () => raw.close(),
  };
  return db;
}
const review = (id: string, over: Partial<HifzEvent> = {}): HifzEvent => ({ id, day: 20800, kind: 'review', ks: [[1, 5]], self: 2, edited_at: 0, ...over });
const dirty = (db: { raw: DatabaseSync }, t: string) => (db.raw.prepare(`select count(*) n from ${t} where dirty = 1`).get() as { n: number }).n;

test('opening twice upgrades once, and a newer file is refused', async () => {
  const db = nodeDb();
  await prepare(db);
  await commit(db, { events: [review('a')] }, 5);
  await prepare(db);
  expect(await readEvents(db)).toHaveLength(1);
  db.raw.exec(`pragma user_version = ${UPGRADES.length + 1}`);
  await expect(prepare(db)).rejects.toThrow('newer');
});

test('an upgrade that fails leaves the file as it was', async () => {
  const db = nodeDb();
  db.raw.exec('create table docs (x)'); // the second table of the first step clashes
  await expect(prepare(db)).rejects.toThrow();
  expect(db.raw.prepare("select count(*) n from sqlite_master where name = 'events'").get()).toEqual({ n: 0 });
  expect(db.raw.prepare('pragma user_version').get()).toEqual({ user_version: 0 });
});

test('what is written is read back, marked to be sent, and can be taken back', async () => {
  const db = nodeDb();
  await prepare(db);
  const one = await commit(db, { events: [review('a')], docs: [{ kind: 'note', key: '255', body: { t: 'x' } }] }, 10);
  expect(await readEvents(db)).toEqual([review('a', { edited_at: 10 })]);
  expect([dirty(db, 'events'), dirty(db, 'docs')]).toEqual([1, 1]);

  const two = await commit(db, { events: [review('a', { self: 3 })], docs: [{ kind: 'note', key: '255', body: { t: 'y' } }] }, 20);
  await commit(db, two.undo, 30);
  expect(await readEvents(db)).toEqual([review('a', { edited_at: 30 })]);
  expect(await readDocs(db)).toEqual([{ kind: 'note', key: '255', body: { t: 'x' }, edited_at: 30 }]);

  await commit(db, one.undo, 40);
  expect((await readEvents(db))[0].deleted).toBe(true);
  expect((await readDocs(db))[0].body).toBeNull();
});

test('an action is written whole or not at all', async () => {
  const db = nodeDb();
  await prepare(db);
  const bad = { kind: 'note', key: null, body: 1 } as never;
  await expect(commit(db, { events: [review('a')], docs: [bad] }, 1)).rejects.toThrow();
  expect(await readEvents(db)).toEqual([]);
});

test('setup is read from the documents, without the deleted ones', () => {
  const s = setupOf([
    { kind: 'ease', key: 'main', body: { until: 7 }, edited_at: 0 },
    { kind: 'date', key: 'x', body: { a: 1, b: 2, d: 3, from: 'f' }, edited_at: 0 },
    { kind: 'date', key: 'y', body: null, edited_at: 0 },
  ]);
  expect(s).toEqual({ wird: null, cycles: {}, dates: { x: { a: 1, b: 2, d: 3, from: 'f' } }, ease: 7 });
});

test('the session under way is one row; old days go, events never do', async () => {
  const db = nodeDb();
  await prepare(db);
  await writeSession(db, { p: 1 }, 1);
  await writeSession(db, { p: 2 }, 2);
  expect(await readSession(db)).toEqual({ p: 2 });
  await writeSession(db, null, 3);
  expect(await readSession(db)).toBeNull();

  await writeDay(db, 20000, { items: [], skip: [] });
  await writeDay(db, 20800, { items: [], skip: ['far'] });
  await commit(db, { events: [review('old', { day: 10000 })] }, 1);
  await tidy(db, 20801, 1e12);
  expect(await readDay(db, 20000)).toBeNull();
  expect(await readDay(db, 20800)).toEqual({ items: [], skip: ['far'] });
  expect(await readEvents(db)).toHaveLength(1);
});
