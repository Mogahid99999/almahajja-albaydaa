/**
 * A take's notes kept on the phone beside its recording, so they can be read again later.
 * Never synced, never sent anywhere; they go when the recording goes.
 */
import { Directory, File, Paths } from 'expo-file-system';

import type { TakeResult } from './useListen';

const dir = () => new Directory(Paths.document, 'tasmee-results');
const fileOf = (id: string) => new File(dir(), `${id.replace(/[^\w-]/g, '_')}.json`);

/** `offsetMs`: how long after the engine began hearing the recording began. */
export type Kept = { v: 1; offsetMs: number; take: TakeResult };

export async function keepResult(id: string, take: TakeResult, offsetMs: number): Promise<void> {
  const d = dir();
  if (!d.exists) d.create();
  const f = fileOf(id);
  if (f.exists) f.delete();
  f.create();
  f.write(JSON.stringify({ v: 1, offsetMs, take } satisfies Kept));
}

export async function readResult(id: string): Promise<Kept | null> {
  try {
    const f = fileOf(id);
    if (!f.exists) return null;
    const x = JSON.parse(await f.text()) as Kept;
    return x?.v === 1 && Array.isArray(x.take?.words) ? x : null;
  } catch {
    return null;
  }
}

export function hasResult(id: string): boolean {
  try {
    return fileOf(id).exists;
  } catch {
    return false;
  }
}

export function dropResult(id: string): void {
  try {
    const f = fileOf(id);
    if (f.exists) f.delete();
  } catch {
    /* Nothing to drop. */
  }
}
