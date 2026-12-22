import * as SQLite from 'expo-sqlite';

import { prepare } from './store';
import type { Db, Value } from './types';

const fileOf = (uid: string) => `hifz-${uid}.db`;

function wrap(raw: SQLite.SQLiteDatabase): Db {
  // expo-sqlite mixes statements of two open transactions on one connection:
  // everything goes through this queue, one after another.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const p = last.then(work, work);
    last = p.catch(() => {});
    return p;
  };
  const direct: Db = {
    exec: (sql) => raw.execAsync(sql),
    run: async (sql, args: Value[] = []) => void (await raw.runAsync(sql, args)),
    all: <T>(sql: string, args: Value[] = []) => raw.getAllAsync<T>(sql, args),
    tx: (work) => work(direct),
    close: () => raw.closeAsync(),
  };
  return {
    exec: (sql) => inTurn(() => direct.exec(sql)),
    run: (sql, args) => inTurn(() => direct.run(sql, args)),
    all: <T>(sql: string, args?: Value[]) => inTurn(() => direct.all<T>(sql, args)),
    tx: (work) => inTurn(() => raw.withTransactionAsync(() => work(direct))),
    close: () => inTurn(() => direct.close()),
  };
}

/** Open the account's own file, brought up to this version of the app. */
export async function openHifzDb(uid: string): Promise<Db> {
  const db = wrap(await SQLite.openDatabaseAsync(fileOf(uid)));
  await prepare(db);
  return db;
}

/** Deleting the account deletes its file. Recordings stay in the student's own folder. */
export const deleteHifzDb = (uid: string): Promise<void> => SQLite.deleteDatabaseAsync(fileOf(uid));
