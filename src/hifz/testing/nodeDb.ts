import { DatabaseSync } from 'node:sqlite';

import { prepare } from '../db/store';
import type { Db, Value } from '../db/types';

/** The phone's database, on the SQLite that comes with Node. */
export async function nodeDb(raw = new DatabaseSync(':memory:')): Promise<Db> {
  const db: Db = {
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
    close: async () => {},
  };
  await prepare(db);
  return db;
}
