export type Value = string | number | null;
/** The few things the store needs from a SQLite connection. */
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, args?: Value[]): Promise<void>;
  all<T>(sql: string, args?: Value[]): Promise<T[]>;
  /** All of it or none; one at a time. */
  tx(work: (db: Db) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}
