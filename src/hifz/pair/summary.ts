/**
 * The session after it ended. Each student's own phone decides what of it goes
 * into their own record: the turns they recited, as reciting from memory, and
 * of the marks only those they accept. What the companion noted is an opinion.
 */
import type { Change } from '../db/store';
import { newId } from '../engine/events';
import { sessionEvent } from '../engine/fold';
import type { HifzState } from '../engine/plan';
import { pageNo, pageSeg } from '../model/words';
import type { Note } from '../store';
import { seen, turnsOf, type Shared, type Side } from './model';

/** left: one of the two ended it · time · conn · admin. `me`: it was I. */
export type Why = 'left' | 'time' | 'conn' | 'admin';
export type SumTurn = { w: 'me' | 'him'; a: number; /** To the end of the furthest page shown; `b0`: as chosen. */ b: number; b0: number; id: string; /** Not to be counted. */ no?: boolean };
export type SumMark = { id: string; by: 'me' | 'him'; g: number; i?: number; t?: string; /** Added to my record. */ ok?: boolean };
export type Summary = {
  v: 1; id: string; name: string; d: number; at: number; sec: number; why: Why; me: boolean;
  turns: SumTurn[]; marks: SumMark[];
  /** Was the sound clear? */
  q?: 0 | 1;
};
/** A document has a size (32 KB on the server). */
const MAX_BYTES = 24_000;
const bytes = (x: unknown): number => {
  let n = 0;
  for (const c of JSON.stringify(x)) n += c.charCodeAt(0) < 128 ? 1 : 2;
  return n;
};

export function summaryOf(s: Shared, me: Side, x: Pick<Summary, 'id' | 'name' | 'd' | 'at' | 'sec' | 'why' | 'me'>): Summary {
  const who = (w: Side) => (w === me ? 'me' : 'him');
  const out: Summary = {
    v: 1, ...x,
    turns: turnsOf(s).map((t) => ({ w: who(t.w), a: t.a, b: Math.min(t.b, pageSeg(pageNo(Math.max(t.a, t.to)))[1]), b0: t.b, id: newId() })),
    marks: seen(s).sort((p, q) => p.turn - q.turn || p.g - q.g).map((m) => ({ id: m.id, by: who(m.by), g: m.g, ...(m.i === undefined ? {} : { i: m.i }), ...(m.t === undefined ? {} : { t: m.t }) })),
  };
  // Mine to them are already with them: those go first.
  while (bytes(out) > MAX_BYTES && out.marks.length) {
    const k = out.marks.findLastIndex((m) => m.by === 'me');
    out.marks.splice(k < 0 ? out.marks.length - 1 : k, 1);
  }
  return out;
}
/** What saving it writes: my turns, and the session itself among the documents. */
export function saveChange(st: HifzState, r: Summary, srcOf: (a: number, b: number) => string): Change {
  const mine = r.turns.filter((t) => t.w === 'me' && !t.no);
  const dur = Math.round(r.sec / Math.max(1, r.turns.length));
  return {
    events: mine.map((t) => {
      const src = srcOf(t.a, t.b);
      return { ...sessionEvent(st, { id: t.id, day: r.d, kind: 'test', a: t.a, b: t.b }), ...(src ? { src } : {}), ...(dur ? { dur } : {}) };
    }),
    docs: [{ kind: 'pair', key: r.id, body: r }],
  };
}
const FROM = 'من رفيقي: ';
/** The marks accepted: places of stumbling, and their words beside mine. */
export function acceptChange(marks: readonly SumMark[], noteAt: (g: number) => Note | null, day: number): Change {
  const notes = new Map<number, Note>();
  const at = new Set<number>();
  for (const m of marks) {
    if (m.t === undefined) {
      at.add(m.g);
      continue;
    }
    const was = notes.get(m.g) ?? noteAt(m.g);
    if (was?.n.includes(m.t)) continue;
    notes.set(m.g, { t: was?.t ?? '', n: (was?.n ? `${was.n} · ${FROM}${m.t}` : FROM + m.t).slice(0, 300), d: day });
  }
  return {
    docs: [
      ...[...at].map((g) => ({ kind: 'stumble' as const, key: String(g), body: { d: day } })),
      ...[...notes].map(([g, body]) => ({ kind: 'note' as const, key: String(g), body })),
    ],
  };
}
