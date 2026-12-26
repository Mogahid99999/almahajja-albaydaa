/**
 * The testers' build tells us how listening went on each phone, with nothing asked of the tester:
 * every take, every refusal, every error, and how the system last ended the app. A report is
 * written to the phone first and sent when there is a connection. Built in only with
 * EXPO_PUBLIC_TASMEE_REPORT=1 — never in a store build, where the result stays on the phone.
 */
import { quranLabTasmee as ql } from '../../modules/quranlab-tasmee';

import type { TasmeeReportKind } from '@/api/tasmeeReports';

import { useShare } from './share';

export const REPORT = process.env.EXPO_PUBLIC_TASMEE_REPORT === '1';
/** Which file of the testers' build this is (its processor kind). */
const BUILD = process.env.EXPO_PUBLIC_TASMEE_BUILD ?? '';
/** Reports kept on the phone while there is no connection; the oldest go first. */
const KEEP = 80;
const MOST = 1_200_000;
const ERRORS_A_RUN = 20;
/** Android's ApplicationExitInfo: the app left by itself (1), the user closed it (10, 11), or it was updated (14, 16). */
const QUIET_EXITS = new Set([1, 10, 11, 14, 16]);

/**
 * The owner's trial build: it needs no server, and keeps on the phone, for the cable, each take's
 * report and the student's voice beside it. Never set in a store build or the testers' updates.
 */
export const LOCAL = REPORT && process.env.EXPO_PUBLIC_TASMEE_LOCAL === '1';
export function copyVoice(uri: string | null | undefined, startedAt: number): void {
  if (!LOCAL || !uri) return;
  try { ql?.copyOut?.(uri, `voice-${startedAt}.${uri.split('.').pop()}`); } catch { /* the take goes on without it */ }
}

type Fs = typeof import('expo-file-system');
const fs = (): Fs => require('expo-file-system') as Fs;
const dir = () => new (fs().Directory)(fs().Paths.document, 'tasmee-reports');

function device(): Record<string, unknown> {
  try {
    const D = require('expo-device') as typeof import('expo-device');
    const C = (require('expo-constants') as typeof import('expo-constants')).default;
    return {
      brand: D.brand,
      model: D.modelName,
      name: D.designName,
      android: D.osVersion,
      os: D.osName,
      api: D.platformApiLevel,
      abis: D.supportedCpuArchitectures,
      ramMb: D.totalMemory ? Math.round(D.totalMemory / 1048576) : null,
      year: D.deviceYearClass,
      app: C.expoConfig?.version ?? null,
      build: BUILD,
    };
  } catch {
    return { build: BUILD };
  }
}

/**
 * A copy of every report waiting, where a computer can read it over the cable: a report the
 * server did not take is then not lost to us (the owner's takes of 2026-12-25 never arrived).
 */
function mirror(): void {
  try {
    const out = ql?.reportsDir?.();
    const d = dir();
    if (!out || !d.exists) return;
    const { File, Directory } = fs();
    const to = new Directory('file://' + out);
    if (!to.exists) to.create({ intermediates: true, idempotent: true });
    for (const f of d.list()) {
      if (!(f instanceof File) || !f.name.endsWith('.json')) continue;
      const copy = new File(to, f.name);
      if (!copy.exists) f.copy(copy);
    }
    const kept = to.list().filter((f): f is InstanceType<Fs['File']> => f instanceof File).sort((p, q) => (p.name < q.name ? -1 : 1));
    for (const f of kept.splice(0, Math.max(0, kept.length - KEEP))) f.delete();
  } catch {
    // The copy is a convenience; the report still waits to be sent.
  }
}

let sending = false;
/** Sends what is waiting, oldest first; stops when there is no connection. */
export async function flush(): Promise<void> {
  if (!REPORT || sending) return;
  sending = true;
  try {
    const d = dir();
    if (!d.exists) return;
    const { File } = fs();
    const files = d.list().filter((f): f is InstanceType<Fs['File']> => f instanceof File && f.name.endsWith('.json')).sort((p, q) => (p.name < q.name ? -1 : 1));
    for (const f of files.splice(0, Math.max(0, files.length - KEEP))) f.delete();
    const { sendTasmeeReport } = require('@/api/tasmeeReports') as typeof import('@/api/tasmeeReports');
    for (const f of files) {
      let row;
      try {
        row = JSON.parse(await f.text());
      } catch {
        f.delete();
        continue;
      }
      try {
        await sendTasmeeReport(row);
        f.delete();
      } catch (e) {
        // The server answered and refused this one: the others are not held back by it.
        if (typeof (e as { code?: unknown } | null)?.code === 'string' && (e as { code: string }).code) continue;
        throw e;
      }
    }
  } catch {
    // No connection or no session yet: they wait for the next time.
  } finally {
    sending = false;
  }
}

let seq = 0;
export function report(kind: TasmeeReportKind, body: Record<string, unknown>, when: number = Date.now()): void {
  if (!REPORT) return;
  // He was asked, and said no: his takes are not told in the testers' build either.
  if (kind <= 2 && useShare.getState().answer === 'no') return;
  try {
    let text = JSON.stringify({ kind, happened: new Date(when).toISOString(), device: device(), body });
    if (text.length > MOST) text = JSON.stringify({ kind, happened: new Date(when).toISOString(), device: device(), body: { ...body, log: 'too long, left out' } });
    if (text.length > MOST) return;
    const d = dir();
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    const f = new (fs().File)(d, `${when}-${seq++}.json`);
    if (f.exists) f.delete();
    f.create();
    f.write(text);
    if (LOCAL) ql?.copyOut?.(f.uri, f.name);
  } catch {
    // A report that cannot be written is lost; the take is not.
  }
  mirror();
  void flush();
}

type Handler = (e: unknown, fatal?: boolean) => void;
let begun = false;
/** Once a run: errors are caught from now on, and what happened before this run is told. */
export function beginReports(): void {
  if (!REPORT || begun) return;
  begun = true;
  try {
    const eu = (globalThis as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(h: Handler): void } }).ErrorUtils;
    if (eu) {
      const before = eu.getGlobalHandler();
      let n = 0;
      eu.setGlobalHandler((e, fatal) => {
        if (n++ < ERRORS_A_RUN) {
          const x = e as { message?: unknown; stack?: unknown } | null;
          report(3, { fatal: !!fatal, message: String(x?.message ?? e).slice(0, 2000), stack: String(x?.stack ?? '').slice(0, 6000) });
        }
        before(e, fatal);
      });
    }
  } catch {
    // Without the handler the takes are still told.
  }
  try {
    const d = dir();
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    const mark = new (fs().File)(d, 'exits.txt');
    const seen = mark.exists ? Number(mark.textSync()) || 0 : 0;
    const exits = (ql?.lastExits?.() ?? []).filter((e) => e.at > seen);
    for (const e of exits) if (!QUIET_EXITS.has(e.reason)) report(4, e, e.at);
    const last = Math.max(seen, ...exits.map((e) => e.at));
    if (last > seen) {
      if (mark.exists) mark.delete();
      mark.create();
      mark.write(String(last));
    }
  } catch {
    // Not every phone tells how it ended the app.
  }
  mirror();
  void flush();
}
