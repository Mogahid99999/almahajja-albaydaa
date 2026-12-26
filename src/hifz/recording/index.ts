/**
 * The student's recordings of their own recitation. Each is a row in the phone's
 * database and a file; neither is ever synced. A take is written down the moment
 * it begins, so one cut off by the app closing is found again.
 */
import { dropResult } from '@/tasmee/keep';

import { newId } from '../engine/events';
import { dayOf } from '../model/words';
import { say, useHifz, withDb } from '../store';
import * as files from './files';
import { fileName, readName } from './names';

/**
 * take: begun or stopped, not saved yet · app: saved, inside the app ·
 * folder: saved, in the student's folder · gone: deleted, until the next opening.
 */
export type RecState = 'take' | 'app' | 'folder' | 'gone';
export type Recording = {
  id: string;
  /** The session it belongs to, finished or still under way. */
  event_id: string | null;
  a: number;
  b: number;
  day: number;
  seconds: number;
  bytes: number;
  name: string;
  uri: string;
  state: RecState;
  created_at: number;
};
const COLS = ['id', 'event_id', 'a', 'b', 'day', 'seconds', 'bytes', 'name', 'uri', 'state', 'created_at'] as const;

const all = (): Recording[] => useHifz.getState().recs;
export const recordingOf = (recs: readonly Recording[], event: string): Recording | undefined => recs.find((r) => r.event_id === event && (r.state === 'app' || r.state === 'folder'));
export const savedOf = (recs: readonly Recording[]): Recording[] => recs.filter((r) => r.state === 'app' || r.state === 'folder').sort((x, y) => y.created_at - x.created_at);
export const takesOf = (recs: readonly Recording[]): Recording[] => recs.filter((r) => r.state === 'take');

async function put(r: Recording): Promise<Recording> {
  useHifz.setState({ recs: [...all().filter((x) => x.id !== r.id), r] });
  await withDb((db) => db.run(`insert or replace into recordings (${COLS.join(', ')}) values (${COLS.map(() => '?').join(', ')})`, COLS.map((c) => r[c])));
  return r;
}
async function drop(id: string): Promise<void> {
  useHifz.setState({ recs: all().filter((x) => x.id !== id) });
  await withDb((db) => db.run('delete from recordings where id = ?', [id]));
}
const byId = (id: string) => all().find((r) => r.id === id);

/** `live`: the take being made now, which is nobody's leftover. */
let live: string | null = null;
export const letGo = (): void => void (live = null);
export const isLive = (id: string): boolean => id === live;
export async function beginTake(x: { session: string; a: number; b: number; uri: string }): Promise<Recording> {
  const at = Date.now();
  const id = newId();
  live = id;
  return put({ id, event_id: x.session, a: x.a, b: x.b, day: dayOf(new Date(at)), seconds: 0, bytes: 0, name: fileName({ ...x, id, at }), uri: x.uri, state: 'take', created_at: at });
}
export async function endTake(id: string, seconds: number): Promise<Recording | null> {
  const r = byId(id);
  return r ? put({ ...r, seconds, bytes: files.sizeOf(r.uri) }) : null;
}
/** Saved on the phone at once; into the student's folder after that, which may take a moment. */
export async function saveTake(id: string): Promise<void> {
  const r = byId(id);
  if (!r) return;
  if (live === id) live = null;
  const kept = await put({ ...r, uri: await files.keepInApp(r.uri, r.name), state: 'app' });
  void toFolder(kept);
}
/** Deleted on the spot; the file stays until the next opening, for «تراجع». */
export async function removeRecording(id: string): Promise<() => void> {
  const r = byId(id);
  if (live === id) live = null;
  if (!r) return () => {};
  await put({ ...r, state: 'gone' });
  return () => void put(r).catch(() => {});
}
/** The session's own number is known when it ends (and changes if it is taken back). */
export async function attach(from: string, to: string): Promise<void> {
  for (const r of all()) if (r.event_id === from) await put({ ...r, event_id: to });
}

// ── The student's folder ──
const moving = new Set<string>();
async function toFolder(r: Recording): Promise<boolean> {
  if (moving.has(r.id) || !(await files.folderReady())) return false;
  moving.add(r.id);
  try {
    const uri = await files.putInFolder(r.uri, r.name);
    const now = byId(r.id);
    // Deleted while it was being moved.
    if (now) await put({ ...now, uri, state: now.state === 'gone' ? 'gone' : 'folder' });
    return true;
  } catch (e) {
    console.warn('hifz: recording to folder', e instanceof Error ? e.message : '');
    return false;
  } finally {
    moving.delete(r.id);
  }
}
/**
 * A copy that stays when the app is deleted: into the student's folder on the phone, beside the
 * downloaded lectures. The folder is asked for if it was never chosen. False: it could not be put there.
 */
export async function keepCopy(id: string): Promise<boolean> {
  await files.chooseFolder();
  const r = byId(id);
  const ok = !!r && (r.state === 'folder' || (r.state === 'app' && (await toFolder(r))));
  void moveAllToFolder();
  return ok;
}
/** All that is still inside the app. */
export async function moveAllToFolder(): Promise<void> {
  for (const r of all()) if (r.state === 'app') await toFolder(r);
}
/** Files in the folder that the phone does not know: after the app was installed again, or moved back. How many were found. */
export async function findInFolder(): Promise<number> {
  const L = await files.inFolder();
  let n = 0;
  for (const f of L) {
    const x = readName(f.name);
    if (!x) continue;
    const known = all().find((r) => r.name === f.name || fileName({ ...r, at: r.created_at }).includes(`_${x.tail}.`));
    if (known) {
      if (known.state === 'folder' && !files.exists(known.uri)) {
        await put({ ...known, uri: f.uri });
        n++;
      }
      continue;
    }
    const event = useHifz.getState().events.find((e) => !e.deleted && e.day === x.day && [...(e.nw ?? []), ...(e.ks ?? []), ...(e.pr ?? [])].some(([a, b]) => a <= x.a && b >= x.b));
    const bytes = files.sizeOf(f.uri);
    // 48 kb/s: near enough until it is played.
    await put({ id: `file-${x.at}-${x.tail}`, event_id: event && !recordingOf(all(), event.id) ? event.id : null, a: x.a, b: x.b, day: x.day, seconds: Math.round(bytes / 6000), bytes, name: f.name, uri: f.uri, state: 'folder', created_at: x.at });
    n++;
  }
  return n;
}

/** At each opening: what was deleted goes for good, empty takes too, and what is inside the app joins the folder. */
export async function tidyRecordings(): Promise<void> {
  for (const r of all()) {
    if (isLive(r.id)) continue;
    if (r.state === 'gone') {
      files.remove(r.uri);
      dropResult(r.id);
      await drop(r.id);
    } else if (r.state === 'take') {
      const bytes = files.sizeOf(r.uri);
      if (bytes < 6000) {
        files.remove(r.uri);
        await drop(r.id);
      } else if (!r.seconds) await put({ ...r, bytes, seconds: Math.round(bytes / 6000) });
    }
  }
  await moveAllToFolder();
}
export const tell = (p: Promise<unknown>, t = 'تعذّر ذلك. حاول مرة أخرى.'): void => void p.catch(() => say(t));
