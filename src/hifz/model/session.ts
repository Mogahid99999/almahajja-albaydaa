/**
 * The session: where it is, what is hidden, and what finishing it writes
 * (prototype: f.js sess/done/rec). Opening a session records nothing. Finishing
 * writes one event with a fixed id; every later choice on the «recorded» screen
 * writes the same event again, worked out from the state BEFORE the session, so
 * nothing is counted twice.
 */
import type { Change } from '../db/store';
import { newId, type HifzEvent, type SelfRating, type WirdDoc } from '../engine/events';
import { sessionEvent, type Folded } from '../engine/fold';
import { keptOf, nearPool, seqOf, type HifzState } from '../engine/plan';
import { both, has, size, some, type Seg, type Segs } from '../engine/segs';
import type { WordLook } from '../wordMask';
import type { Start } from './picker';
import { keptShare, pageNo, pageSeg } from './words';

export type RepKind = 'new' | 'near' | 'far';
/** What is kept of a session under way, so closing the app loses nothing. */
export type Mark = {
  k: Start;
  a: number;
  b: number;
  src: string;
  /** What is left of the portion it was started from. */
  q: Segs;
  /** Shown page (1–604) and ayah. */
  p: number;
  g: number;
  rp: number;
  rn: number;
  /** Hiding level. */
  lv: number;
  /** Seconds spent before this opening. */
  sec: number;
  /** Reciting from memory: the text is hidden. */
  test: boolean;
  /** What its recordings are known by until it is finished. */
  id?: string;
};
export const newMark = (k: Start, a: number, b: number, x: Partial<Mark> = {}): Mark => ({
  k, a, b, src: '', q: [], p: pageNo(a), g: a, rp: 1, rn: 0, lv: 0, sec: 0, test: k === 'test', ...x,
});

/** Near, far or new: which default number of repetitions applies. */
export function repKind(st: HifzState, k: Start, a: number, b: number, src: string): RepKind {
  if (k === 'new') return 'new';
  if (src === 'near' || src === 'far') return src;
  const near = nearPool({ ...st, rv: { ...st.rv, near: { ...st.rv.near, on: true } } });
  return size(both([[a, b]], near)) > (b - a + 1) / 2 ? 'near' : 'far';
}
export const REP_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 0];

// ── Hiding ──
export const HIDE_LEVELS = ['النص كامل', 'إخفاء كلمات', 'إخفاء أكثر', 'أول كلمة فقط', 'إخفاء كامل'] as const;
export const HIDE_ALL = 4;
/** The look of a word by the level alone; outside the passage it is faint and never hidden. */
export const hideRule =
  (text: readonly string[], a: number, b: number, level: number) =>
  (g: number, w: number): WordLook => {
    if (g < a || g > b) return 'outside';
    if (level === 0 || (w === 0 && text[g].startsWith('۞'))) return 'plain';
    const first = text[g].startsWith('۞') ? 1 : 0;
    const hidden = level === 1 ? (w * 7 + g) % 3 === 1 : level === 2 ? (w * 7 + g) % 3 !== 0 : level === 3 ? w > first : true;
    return hidden ? 'hidden' : 'plain';
  };
/**
 * The next hidden word, or every hidden word of the next ayah that has any:
 * from the shown page on, then what comes before it.
 */
export function nextHidden(
  text: readonly string[],
  look: (g: number, w: number) => WordLook,
  x: { a: number; b: number; from: number; one: boolean },
): [number, number][] {
  const order = [...Array.from({ length: x.b - x.from + 1 }, (_, i) => x.from + i), ...Array.from({ length: x.from - x.a }, (_, i) => x.a + i)];
  for (const g of order) {
    const hidden = text[g].split(' ').flatMap((_, w): [number, number][] => (look(g, w) === 'hidden' ? [[g, w]] : []));
    if (hidden.length) return x.one ? hidden.slice(0, 1) : hidden;
  }
  return [];
}

// ── Finishing ──
/** What the student chose on the «recorded» screen. */
export type Outcome = {
  id: string;
  k: Start;
  /** As opened; `upTo` may end it at the page the student stopped on. */
  a: number;
  b: number;
  src: string;
  self: SelfRating;
  /** '' : a review that changes nothing about what is memorized. */
  status: 'kept' | 'learn' | '';
  note: string;
  sec: number;
  rn: number;
  /** Last page gone over, 0: all of it. */
  upTo: number;
  /** Go on from here next time, although it does not follow the last place. */
  move: boolean;
  /** Review it in this many days, 0: no date. */
  later: number;
  laterId: string;
};
export const newOutcome = (m: Mark, sec: number): Outcome => ({
  id: newId(), k: m.k, a: m.a, b: m.b, src: m.src, self: 0, status: m.k === 'new' ? 'kept' : '', note: '', sec, rn: m.rn, upTo: 0, move: false, later: 0, laterId: newId(),
});
export const endOf = (o: Pick<Outcome, 'b' | 'upTo'>): number => (o.upTo ? Math.min(o.b, pageSeg(o.upTo)[1]) : o.b);

/** Memorizing somewhere that does not follow the last place: ask where to go on from. */
export function asksWhere(before: HifzState, o: Outcome): boolean {
  const pos = before.rv.pos;
  if (o.k !== 'new' || o.status !== 'kept' || pos === null || o.src === 'new') return false;
  const { s, rank } = seqOf(before.rv.dir);
  const K = keptOf(before);
  let i = rank[pos] + 1;
  while (i < rank[o.a] && has(K, s[i])) i++;
  return !(i === rank[o.a] && rank[endOf(o)] > rank[pos]);
}

/**
 * Everything the outcome writes. `wird` is the document as it was before the
 * session, written back when the student changes their mind.
 */
export function outcomeChange(before: Folded, o: Outcome, day: number, wird: WirdDoc | null): Required<Change> {
  const b = endOf(o);
  const base = sessionEvent(before, { id: o.id, day, kind: o.k, a: o.a, b, ...(o.status ? { status: o.status } : {}) });
  const event: HifzEvent = {
    ...base,
    ...(o.src ? { src: o.src } : {}),
    ...(o.self ? { self: o.self } : {}),
    ...(o.sec >= 1 ? { dur: Math.round(o.sec) } : {}),
    ...(o.note.trim() ? { note: o.note.trim() } : {}),
    ...(o.rn ? { rp: o.rn } : {}),
  };
  const docs: Required<Change>['docs'] = [
    { kind: 'date', key: o.laterId, body: o.later && o.status !== 'learn' ? { a: o.a, b, d: day + o.later, from: o.id } : null },
  ];
  const asks = asksWhere(before, o);
  if (asks || o.move) {
    const moved: WirdDoc = { ...(wird ?? before.rv), pos: b, posFrom: o.laterId };
    docs.push({ kind: 'wird', key: 'main', body: asks && o.move ? moved : wird });
  }
  return { events: [event], docs };
}
/** Take the whole outcome back. */
export function undoChange(c: Required<Change>, wird: WirdDoc | null): Change {
  return {
    events: c.events.map((e) => ({ ...e, deleted: true })),
    docs: c.docs.map((d) => ({ kind: d.kind, key: d.key, body: d.kind === 'wird' ? wird : null })),
  };
}
/** How many ayat were added to what is memorized. */
export const gained = (c: Required<Change>): number => size(c.events[0].nw ?? []);
export const mostlyKept = (st: HifzState, [a, b]: Seg): boolean => keptShare(keptOf(st), a, b) > 0.5;
/** Whether something in the plan will bring this passage back by itself. */
export const covered = (seg: Seg, pools: readonly Segs[]): boolean => pools.some((p) => some(both([seg], p)));
