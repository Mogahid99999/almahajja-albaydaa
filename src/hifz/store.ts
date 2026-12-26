/**
 * The memorization module's state on this phone: the student's facts as read
 * from the local database, and what the engine makes of them. Every change goes
 * through `act`, which writes first and then shows, and answers how to take it
 * back. Nothing here needs a connection.
 */
import { markQuran, QU } from '@/quran/usage';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { deleteHifzDb, openHifzDb } from './db/open';
import {
  commit, moveAll, readDay, readDocs, readEvents, readMeta, readSession, setupOf, tidy, writeDay, writeMeta, writeSession,
  type Change, type Doc, type DocKind,
} from './db/store';
import { applyReply, dropCopy, oldNotes, retryRefused, syncFacts, takeBatch, type Batch, type OldNote, type Reply, type SyncFacts } from './db/sync';
import type { Db } from './db/types';
import type { HifzEvent, HifzSetup, WirdDoc } from './engine/events';
import { emptyState, fold, type Folded } from './engine/fold';
import type { Goal } from './engine/metrics';
import type { DayPlan } from './engine/plan';
import type { Segs } from './engine/segs';
import { EMPTY_TODAY, planToday, withShown, type Today } from './model/day';
import type { By, Start } from './model/picker';
import { examEvent, leftOf, timeUp, type LiveExam } from './model/exam';
import type { Mark } from './model/session';
import { dayOf } from './model/words';
import type { Recording } from './recording';

export type View = 'page' | 'flow' | 'ayah';
export type Prefs = {
  /** Size of the text in «نص أكبر» and «آية آية», 0–3. */
  size: number;
  reps: { new: number; near: number; far: number };
  onHome: boolean;
  /** Reminders by kind; `lapse` is the evening nudge, the morning after and the long-absence ones when the wird is left. */
  rem: { near: boolean; far: boolean; cyc: boolean; goal: boolean; lapse: boolean };
  remT: string;
  /** The ready-made portion was turned down. */
  noOffer: boolean;
  view: View;
  /** «مصحف المدينة» as printed, the same page in the coloured letters, or the simplified script that needs no download. */
  mushaf: 'print' | 'tajweed' | 'simple';
  by: By;
  /** A page was turned by a swipe: the hint has done its work. */
  swiped: boolean;
  /** Days the student without a plan chose to be measured by in the comparison. */
  cwd: number[];
  /** The reciter: whom (null: the server's default), what he repeats and how often, the silence after each ayah (in its own lengths). */
  hear: { who: string | null; loop: 'none' | 'ayah' | 'passage'; n: number; gap: number; speed: number; show: boolean };
  /** The smart تسميع: the app begins listening when the student presses «ابدأ», or by itself as soon as the text is hidden. */
  listenGo: 'tap' | 'auto';
  /** After a word or an ayah left out: what he reads next still appears (false), or nothing appears until he reads what he left (true). */
  listenHold: boolean;
  /** The phone vibrates once at a slip, or again each time he speaks until the word is read. */
  listenBuzz: 'once' | 'again';
  /** The app's voice while it listens (where the build has recordings of the words): it opens after a silence, and says a mistake not put right. */
  listenOpen: boolean;
  /** Seconds of silence before it opens. (Was `listenOpenAfter`, 30 by default: renamed so that 20 reaches the phones that had saved 30.) */
  listenOpenSecs: number;
  listenOpenWords: number;
  listenFix: boolean;
  listenFixTries: number;
};
export const DEFAULT_PREFS: Prefs = {
  size: 1,
  reps: { new: 5, near: 5, far: 1 },
  onHome: true,
  rem: { near: true, far: true, cyc: true, goal: true, lapse: true },
  remT: '20:00',
  noOffer: false,
  view: 'page',
  mushaf: 'print',
  by: 'touch',
  swiped: false,
  cwd: [],
  hear: { who: null, loop: 'none', n: 5, gap: 0, speed: 1, show: true },
  listenGo: 'tap',
  listenHold: true,
  listenBuzz: 'again',
  listenOpen: true,
  listenOpenSecs: 20,
  listenOpenWords: 1,
  listenFix: true,
  listenFixTries: 3,
};
export type Note = { t: string; n: string; d: number };
export type Similar = { sv: boolean; n: string };
/** The last choice of each action, and whether it was memorized then. */
export type LastPicks = Partial<Record<Start, { L: Segs; kept: boolean }>>;
type SessionRow = { live?: Mark | null; resume?: Mark | null };

export type Toast = { id: number; text: string; label?: string; action?: () => void };

export type HifzStore = {
  uid: string | null;
  status: 'off' | 'loading' | 'ready' | 'error';
  day: number;
  events: HifzEvent[];
  docs: Map<string, Doc>;
  setup: HifzSetup;
  st: Folded;
  today: Today;
  plan: DayPlan;
  prefs: Prefs;
  /** A session left before it was finished. */
  resume: Mark | null;
  last: LastPicks;
  /** An exam left before it was finished. */
  exam: LiveExam | null;
  /** About files on this phone; never sent (recording/). */
  recs: Recording[];
  toast: Toast | null;
};

const EMPTY: Omit<HifzStore, 'uid' | 'status' | 'toast'> = {
  day: 0, events: [], docs: new Map(), setup: { wird: null, cycles: {}, dates: {}, ease: 0 }, st: emptyState(), today: EMPTY_TODAY,
  plan: { items: [], notes: [], w: 0 }, prefs: DEFAULT_PREFS, resume: null, last: {}, exam: null, recs: [],
};
export const useHifz = create<HifzStore>(() => ({ uid: null, status: 'off', toast: null, ...EMPTY }));
const { getState: get, setState: set } = useHifz;

let db: Db | null = null;
/** For what else is kept on the phone only. */
export const withDb = async (work: (db: Db) => Promise<void>): Promise<void> => (db ? work(db) : undefined);
let opening = 0;
const now = () => dayOf(new Date());
const docKey = (kind: DocKind, key: string) => `${kind}:${key}`;
const quiet = (p: Promise<unknown>) => void p.catch((e) => console.warn('hifz', e));

/** Everything worked out from the facts, for day `day`. */
function derive(events: HifzEvent[], docs: Map<string, Doc>, day: number, row: Today) {
  const setup = setupOf(docs.values());
  const st = fold(events, setup);
  const plan = planToday(st, day, row);
  const today = withShown(row, plan);
  const saved = docs.get(docKey('prefs', 'main'))?.body as Partial<Prefs> | null | undefined;
  // `rem` is merged key by key: a reminder added after the student saved their choices starts at its default.
  return { events, docs, setup, st, plan, today, day, prefs: { ...DEFAULT_PREFS, ...saved, rem: { ...DEFAULT_PREFS.rem, ...saved?.rem } } };
}
function show(x: ReturnType<typeof derive>, was: Today): void {
  set(x);
  if (x.today !== was && db) quiet(writeDay(db, x.day, x.today));
}

/** The file used until the phone has an account: the first launch may be without a connection. */
export const NO_ACCOUNT = 'local';
async function takeIn(mine: Db): Promise<void> {
  const before = await openHifzDb(NO_ACCOUNT);
  try {
    await moveAll(before, mine);
  } finally {
    await before.close();
  }
}

/** Open the account's own file. Safe to call again; another account closes the first. */
export async function openHifz(uid: string): Promise<void> {
  if (get().uid === uid && get().status !== 'error') return;
  const mine = ++opening;
  const old = db;
  db = null;
  set({ uid, status: 'loading', ...EMPTY });
  let opened: Db | null = null;
  try {
    await old?.close().catch(() => {});
    opened = await openHifzDb(uid);
    if (uid !== NO_ACCOUNT) await takeIn(opened).catch((e) => console.warn('hifz: first file', e));
    const day = now();
    const [events, docs, row, session, last] = [
      await readEvents(opened),
      await readDocs(opened),
      (await readDay(opened, day)) as Today | null,
      await readSession<SessionRow>(opened),
      await readMeta(opened, 'last'),
    ];
    const exam = await readMeta(opened, 'exam');
    const recs = await opened.all<Recording>('select * from recordings');
    if (mine !== opening) return void opened.close().catch(() => {});
    db = opened;
    const x = derive(events, new Map(docs.map((d) => [docKey(d.kind, d.key), d])), day, row ?? EMPTY_TODAY);
    show(x, row ?? EMPTY_TODAY);
    // A session still «live» here was cut off by the app closing.
    set({ status: 'ready', resume: session?.live ?? session?.resume ?? null, last: last ? (JSON.parse(last) as LastPicks) : {}, exam: exam ? (JSON.parse(exam) as LiveExam | null) : null, recs });
    watchExam();
    quiet(tidy(opened, day, Date.now()));
    await retryRefused(opened, day).catch((e) => console.warn('hifz: refused', e));
  } catch (e) {
    console.warn('hifz: open', e);
    if (mine !== opening) return;
    quiet(opened?.close() ?? Promise.resolve());
    set({ status: 'error' });
  }
}
export function closeHifz(): void {
  opening++;
  const old = db;
  db = null;
  set({ uid: null, status: 'off', toast: null, ...EMPTY });
  quiet(old?.close() ?? Promise.resolve());
}

/** The file itself, after the account was deleted. */
export async function deleteHifz(uid: string): Promise<void> {
  if (get().uid === uid) {
    opening++;
    const old = db;
    db = null;
    set({ uid: null, status: 'off', toast: null, ...EMPTY });
    await old?.close().catch(() => {});
  }
  await deleteHifzDb(uid);
}

/** A new day may have begun while the app stayed open. */
export async function refreshDay(): Promise<void> {
  const day = now();
  const s = get();
  if (!db || s.status !== 'ready' || s.day === day) return;
  const row = ((await readDay(db, day)) as Today | null) ?? EMPTY_TODAY;
  const t = get();
  if (t.day !== day) show(derive(t.events, t.docs, day, row), row);
}

// ── Changes ──
const wrote = new Set<() => void>();
/** Told after every change the student makes, not after what comes from the server. */
export function onWrite(f: () => void): () => void {
  wrote.add(f);
  return () => void wrote.delete(f);
}
/** A session the student did, for the dashboard (0193). */
const DONE_KINDS = new Set(['new', 'review', 'test', 'random']);
let queue: Promise<unknown> = Promise.resolve();
/** Write one action, then show it. Answers the change that takes it back. */
export function act(change: Change): Promise<Change> {
  const work = async (): Promise<Change> => {
    const file = db;
    if (!file) throw new Error('hifz: closed');
    const { written, undo } = await commit(file, change, Date.now());
    for (const e of written.events) if (!e.deleted) markQuran(e.kind === 'quiz' ? QU.EXAM : DONE_KINDS.has(e.kind) ? QU.DONE : QU.OPEN);
    if (file !== db) return undo;
    const s = get();
    const ids = new Set(written.events.map((e) => e.id));
    const events = written.events.length ? [...s.events.filter((e) => !ids.has(e.id)), ...written.events] : s.events;
    const docs = written.docs.length ? new Map(s.docs) : s.docs;
    for (const d of written.docs) docs.set(docKey(d.kind, d.key), d);
    show(derive(events, docs, s.day, s.today), s.today);
    for (const f of written.events.length || written.docs.length ? wrote : []) f();
    return undo;
  };
  const p = queue.then(work, work);
  queue = p.catch(() => {});
  return p.catch((e) => {
    say('تعذّر الحفظ على الهاتف. حاول مرة أخرى.');
    throw e;
  });
}
/** What comes from outside joins the state in memory. */
function join(events: HifzEvent[], docs: Doc[]): void {
  if (!events.length && !docs.length) return;
  const s = get();
  const ids = new Set(events.map((e) => e.id));
  const all = new Map(s.docs);
  for (const d of docs) all.set(docKey(d.kind, d.key), d);
  show(derive([...s.events.filter((e) => !ids.has(e.id)), ...events], all, s.day, s.today), s.today);
}

// ── The exchange with the server ──
/** One round. `send` may be cut off at any point: nothing is lost, nothing is done twice. */
export async function exchange(send: (uid: string, b: Batch) => Promise<Reply>): Promise<{ more: boolean }> {
  const file = db;
  const { uid } = get();
  if (!file || !uid || uid === NO_ACCOUNT) return { more: false };
  const batch = await takeBatch(file, Date.now());
  const reply = await send(uid, batch);
  const work = async () => {
    const { events, docs } = await applyReply(file, batch, reply, Date.now());
    if (file === db) join(events, docs);
  };
  const p = queue.then(work, work);
  queue = p.catch(() => {});
  await p;
  return { more: reply.more || reply.reset };
}
export const readSyncFacts = async (): Promise<SyncFacts | null> => (db ? syncFacts(db) : null);
export const readOldNotes = async (): Promise<OldNote[]> => (db ? oldNotes(db) : []);
export async function restoreNote(x: OldNote): Promise<void> {
  await act(setDoc('note', String(x.g), x.body));
  if (db) await dropCopy(db, x.id);
}

// ── A guest who signed in to an account they already had ──
export const readNote = async (k: string): Promise<string | null> => (db ? readMeta(db, k) : null);
export const keepNote = async (k: string, v: string): Promise<void> => void (db && (await writeMeta(db, k, v)));
/** How much a guest's file holds: things done, and things set up. */
export async function workIn(uid: string): Promise<number> {
  const file = await openHifzDb(uid);
  try {
    const [events, docs] = [await readEvents(file), await readDocs(file)];
    return events.filter((e) => !e.deleted).length + docs.filter((d) => d.body !== null && !['prefs', 'read', 'week'].includes(d.kind)).length;
  } finally {
    await file.close();
  }
}
/** Move it into the open account. */
export async function takeWork(uid: string): Promise<void> {
  const mine = db;
  if (!mine) throw new Error('hifz: closed');
  const from = await openHifzDb(uid);
  try {
    await moveAll(from, mine);
  } finally {
    await from.close();
  }
  if (mine !== db) return;
  join(await readEvents(mine), await readDocs(mine));
  wrote.forEach((f) => f());
}

/** Write an action and offer to take it back. */
export async function actWithUndo(change: Change, text: string): Promise<void> {
  const undo = await act(change);
  say(text, 'تراجع', () => quiet(act(undo).then(() => say('أُعيد كما كان'))));
}
export const setDoc = (kind: DocKind, key: string, body: unknown): Change => ({ docs: [{ kind, key, body }] });
export function setPrefs(p: Partial<Prefs>): void {
  const prefs = { ...get().prefs, ...p };
  set({ prefs }); // at once: two quick presses must not start from the same value
  quiet(act(setDoc('prefs', 'main', prefs)));
}

/** Put off for today only, or ask for the next portion of a cycle now. */
export function changeToday(next: (t: Today) => Today): void {
  const s = get();
  const row = next(s.today);
  if (db) quiet(writeDay(db, s.day, row));
  show(derive(s.events, s.docs, s.day, row), row);
}
export function rememberPick(k: Start, L: Segs, kept: boolean): void {
  const last = { ...get().last, [k]: { L, kept } };
  set({ last });
  if (db) quiet(writeMeta(db, 'last', JSON.stringify(last)));
}

// ── The exam under way ──
/** Kept on the phone with every answer; nothing is sent until it ends. */
export function keepExam(x: LiveExam | null): void {
  set({ exam: x });
  if (db) quiet(writeMeta(db, 'exam', JSON.stringify(x)));
  watchExam();
}
let bell: ReturnType<typeof setTimeout> | null = null;
/** The time allowed runs out wherever the student is: in the exam, elsewhere in the app, or with it closed (then at the next opening). */
function watchExam(): void {
  if (bell) clearTimeout(bell);
  bell = null;
  const { exam } = get();
  if (!exam?.lim || exam.done.length >= exam.L.length) return;
  if (timeUp(exam, Date.now())) quiet(endExam().then((id) => void (id && say('انتهى وقت الاختبار، وحُفظت نتيجته في السجل'))));
  else bell = setTimeout(watchExam, Math.max(50, leftOf(exam, Date.now())! * 1000));
}
/** Write what was answered, once, whatever happens in between: the event has the exam's own id. */
let ending: Promise<string | null> | null = null;
export const endExam = (): Promise<string | null> => (ending ??= writeExam().finally(() => (ending = null)));
async function writeExam(): Promise<string | null> {
  const { exam } = get();
  // One whose time ran out with the app closed belongs to the day it ran out.
  const at = Math.min(Date.now(), exam?.lim && exam.at !== undefined ? exam.at + exam.lim * 60_000 : Infinity);
  const e = exam && examEvent(exam, dayOf(new Date(at)), Date.now());
  if (e) await act({ events: [e] });
  if (get().exam?.id === exam?.id) keepExam(null);
  return e?.id ?? null;
}

// ── The session under way ──
let live: Mark | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
function saveSession(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!db) return;
  const { resume } = get();
  quiet(writeSession(db, live || resume ? ({ live, resume } satisfies SessionRow) : null, Date.now()));
}
/** Keep the place of the open session: soon after each change, at once when the app leaves the screen. */
export function keepPlace(m: Mark | null): void {
  live = m;
  timer ??= setTimeout(saveSession, 250);
}
/** The session is over. `resume`: what to offer to go on with, undefined: leave as it is. */
export function endSession(resume?: Mark | null): void {
  live = null;
  if (resume !== undefined) set({ resume });
  saveSession();
}
AppState.addEventListener('change', (s) => {
  if (s === 'active') {
    quiet(refreshDay());
    watchExam();
  } else if (timer) saveSession();
});

// ── Passing messages ──
let toastId = 0;
export function say(text: string, label?: string, action?: () => void): void {
  set({ toast: { id: ++toastId, text, label, action } });
}
export const hush = (): void => set({ toast: null });

// ── Reading ──
export const noteOf = (docs: Map<string, Doc>, g: number): Note | null => (docs.get(`note:${g}`)?.body as Note | null | undefined) ?? null;
export const stumbled = (docs: Map<string, Doc>, g: number): boolean => !!docs.get(`stumble:${g}`)?.body;
export type Spot = { g: number; note: Note | null; stumble: boolean; d: number };
/** Ayat with a note or marked as a stumble, in mushaf order. */
export function spotsOf(docs: Map<string, Doc>, a = 0, b = 6235): Spot[] {
  const out = new Map<number, Spot>();
  for (const d of docs.values()) {
    if ((d.kind !== 'note' && d.kind !== 'stumble') || d.body === null) continue;
    const g = Number(d.key);
    if (g < a || g > b) continue;
    const s = out.get(g) ?? { g, note: null, stumble: false, d: 0 };
    if (d.kind === 'note') s.note = d.body as Note;
    else s.stumble = true;
    s.d = Math.max(s.d, (d.body as { d: number }).d);
    out.set(g, s);
  }
  return [...out.values()].sort((x, y) => x.g - y.g);
}
export const goalsOf = (docs: Map<string, Doc>): (Goal & { id: string })[] =>
  [...docs.values()].filter((d) => d.kind === 'goal' && d.body !== null).map((d) => ({ ...(d.body as Goal), id: d.key })).sort((x, y) => (x.id < y.id ? -1 : 1));
export const similarOf = (docs: Map<string, Doc>, key: string): Similar => ({ sv: false, n: '', ...(docs.get(`similar:${key}`)?.body as Partial<Similar> | null | undefined) });
export const wirdOf = (docs: Map<string, Doc>): WirdDoc | null => (docs.get('wird:main')?.body as WirdDoc | null | undefined) ?? null;
