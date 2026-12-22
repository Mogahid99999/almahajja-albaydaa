/**
 * What two companions share while one recites to the other (TRD 11.3), and how
 * their two copies meet again after either was away. Nothing here speaks to
 * anything: the client hands it messages and sends what it answers.
 *
 * Who owns what, so that nothing is ever decided twice: the one reciting owns
 * the place; each owns the passage they recite and the marks they made; the
 * turn is a number that only goes up. So a message heard twice, late or not at
 * all changes nothing that the whole state, exchanged at every meeting, does
 * not put right.
 */
import { has, type Seg } from '../engine/segs';

export const PROTOCOL = 1;
/** a: the one who asked. */
export type Side = 'a' | 'b';
export const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');

/** On a word, on a whole ayah (no `i`), or a note on it (`t`). `n` goes up with every change of it. */
export type PMark = { id: string; turn: number; g: number; i?: number; t?: string; by: Side; n: number; off?: true };
/** `to`: as far as was recited. */
export type Turn = { w: Side; a: number; b: number; to: number };
export type Shared = {
  seg: Record<Side, Seg>;
  role: Side;
  turn: number;
  /** Where the one reciting is, and the furthest they reached. */
  g: number;
  far: number;
  marks: PMark[];
  turns: Turn[];
  /** Who proposed to change places. */
  ask: Side | null;
};
export const MAX_MARKS = 80;
export const NOTE_MAX = 200;

/** Everything but the marks: those go after it in parts, as a message has a size. */
export type Hi = Omit<Shared, 'marks' | 'ask'>;
export type Msg =
  | { t: 'hi'; fp: string; s: Hi; re?: true }
  | { t: 'marks'; L: PMark[] }
  | { t: 'pos'; g: number; turn: number; /** Their page follows. */ go?: true }
  | { t: 'seg'; a: number; b: number }
  | { t: 'hint'; turn: number; g?: number }
  | { t: 'help'; turn: number }
  | { t: 'ask' | 'ok' | 'nah'; turn: number };

export const begin = (first: Side, seg: Record<Side, Seg>): Shared => ({ seg, role: first, turn: 0, g: seg[first][0], far: seg[first][0], marks: [], turns: [], ask: null });

const into = (g: number, [a, b]: Seg) => Math.min(b, Math.max(a, g));
const closed = (s: Shared): Turn => ({ w: s.role, a: s.seg[s.role][0], b: s.seg[s.role][1], to: s.far });
/** The turns as they are now, the open one with them. */
export const turnsOf = (s: Shared): Turn[] => [...s.turns, closed(s)];

/** The two change places: the turn is written down, and the other begins their passage. */
export function swap(s: Shared): Shared {
  const role = other(s.role);
  return { ...s, turns: turnsOf(s), role, turn: s.turn + 1, g: s.seg[role][0], far: s.seg[role][0], ask: null };
}
export const move = (s: Shared, g: number): Shared => {
  const at = into(g, s.seg[s.role]);
  return { ...s, g: at, far: Math.max(s.far, at) };
};
/** Another passage for one of the two; the turn in hand begins again with it. */
export const choose = (s: Shared, w: Side, seg: Seg): Shared => ({ ...s, seg: { ...s.seg, [w]: seg }, ...(w === s.role ? { g: seg[0], far: seg[0] } : {}) });

// ── Marks ──
export const seen = (s: Pick<Shared, 'marks'>): PMark[] => s.marks.filter((m) => !m.off);
/** Touched again, it goes away. null: there are as many as can be kept. */
export function toggle(s: Shared, by: Side, x: { g: number; i?: number }, id: string): { s: Shared; m: PMark } | null {
  const was = s.marks.find((m) => m.by === by && m.turn === s.turn && m.g === x.g && m.i === x.i && m.t === undefined);
  return put(s, was ? { ...was, off: was.off ? undefined : true, n: was.n + 1 } : { id, turn: s.turn, by, n: 0, ...x });
}
export const noteOn = (s: Shared, by: Side, g: number): PMark | undefined => seen(s).find((m) => m.by === by && m.turn === s.turn && m.g === g && m.t !== undefined);
export function write(s: Shared, by: Side, g: number, text: string, id: string): { s: Shared; m: PMark } | null {
  const t = text.trim().slice(0, NOTE_MAX);
  const was = noteOn(s, by, g);
  if (!t && !was) return null;
  return put(s, was ? { ...was, t: t || was.t, off: t ? undefined : true, n: was.n + 1 } : { id, turn: s.turn, by, n: 0, g, t });
}
function put(s: Shared, m: PMark): { s: Shared; m: PMark } | null {
  const isNew = !s.marks.some((x) => x.id === m.id);
  if (isNew && s.marks.filter((x) => x.by === m.by).length >= MAX_MARKS) return null;
  return { s: { ...s, marks: isNew ? [...s.marks, m] : s.marks.map((x) => (x.id === m.id ? m : x)) }, m };
}

// ── Meeting ──
export const hiOf = ({ marks: _, ask: __, ...s }: Shared): Hi => s;
/** The marks in messages of a size that arrives. */
export function inParts(marks: readonly PMark[], n = 15): PMark[][] {
  const out: PMark[][] = [];
  for (let i = 0; i < marks.length; i += n) out.push(marks.slice(i, i + n));
  return out;
}
/** Their state joins mine: after a first meeting, or after either was away. */
function meet(s: Shared, me: Side, x: Hi): Shared {
  const him = other(me);
  const seg = { ...s.seg, [him]: x.seg[him] };
  if (x.turn > s.turn) {
    // They went on without me: I may have recited further than they heard.
    const turns = x.turns.map((t, i) => (i === s.turn && t.w === me && s.role === me ? { ...t, to: into(Math.max(t.to, s.far), [t.a, t.b]) } : t));
    return { ...s, seg, role: x.role, turn: x.turn, turns, ask: null, g: x.g, far: x.far };
  }
  if (x.turn < s.turn) return { ...s, seg };
  return s.role === him ? { ...s, seg, g: into(x.g, seg[him]), far: into(Math.max(x.far, x.g), seg[him]) } : { ...s, seg };
}

const int = (v: unknown): v is number => Number.isInteger(v);
const ayah = (v: unknown): v is number => int(v) && v >= 0 && v < 6236;
const seg = (v: unknown): v is Seg => Array.isArray(v) && v.length === 2 && ayah(v[0]) && ayah(v[1]) && v[0] <= v[1];
const side = (v: unknown): v is Side => v === 'a' || v === 'b';
const turn = (v: unknown): v is Turn => { const t = v as Turn; return !!t && side(t.w) && seg([t.a, t.b]) && ayah(t.to); };
const hi = (v: unknown): v is Hi => {
  const s = v as Hi;
  return !!s && !!s.seg && seg(s.seg.a) && seg(s.seg.b) && side(s.role) && int(s.turn) && s.turn >= 0 && ayah(s.g) && ayah(s.far) && Array.isArray(s.turns) && s.turns.length <= 200 && s.turns.length === s.turn && s.turns.every(turn);
};
const mark = (v: unknown, by: Side): v is PMark => {
  const m = v as PMark;
  return !!m && typeof m.id === 'string' && m.id.length <= 40 && m.by === by && int(m.turn) && ayah(m.g) && int(m.n) && (m.i === undefined || (int(m.i) && m.i >= 0 && m.i < 200)) && (m.t === undefined || (typeof m.t === 'string' && m.t.length <= NOTE_MAX));
};

export const pack = (m: Msg): string => JSON.stringify({ v: PROTOCOL, ...m });
/** null: not ours, or not sound. What comes from another phone is never trusted to be well made. */
export function unpack(raw: string, me: Side): Msg | 'old' | null {
  let m: (Msg & { v?: number }) | null;
  try {
    m = JSON.parse(raw) as Msg & { v?: number };
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  if (m.v !== PROTOCOL) return int(m.v) ? 'old' : null;
  switch (m.t) {
    case 'hi': return typeof m.fp === 'string' && hi(m.s) ? m : null;
    case 'marks': return Array.isArray(m.L) && m.L.length <= MAX_MARKS ? { ...m, L: m.L.filter((x) => mark(x, other(me))) } : null;
    case 'pos': return ayah(m.g) && int(m.turn) ? m : null;
    case 'seg': return seg([m.a, m.b]) ? m : null;
    case 'hint': return int(m.turn) && (m.g === undefined || ayah(m.g)) ? m : null;
    case 'help': case 'ask': case 'ok': case 'nah': return int(m.turn) ? m : null;
    default: return null;
  }
}

/** What a message changes, and what it asks this phone to do. */
export type Heard = { s: Shared; send?: Msg[]; /** Their page is to be shown. */ go?: true; hint?: number; help?: true; swapped?: true; asked?: true; refused?: true };
export function hear(s: Shared, me: Side, m: Exclude<Msg, { t: 'hi' }> | { t: 'hi'; s: Hi }): Heard {
  const him = other(me);
  switch (m.t) {
    case 'hi': {
      const next = meet(s, me, m.s);
      return { s: next, ...(next.turn !== s.turn ? { swapped: true as const } : {}) };
    }
    case 'marks': {
      const mine = new Map(s.marks.map((x) => [x.id, x]));
      for (const x of m.L) {
        const was = mine.get(x.id);
        if (was ? was.by === him && x.n > was.n : mine.size < 2 * MAX_MARKS) mine.set(x.id, x);
      }
      return { s: { ...s, marks: [...mine.values()] } };
    }
    case 'pos':
      return s.role === him && m.turn === s.turn && has([s.seg[him]], m.g) ? { s: move(s, m.g), ...(m.go ? { go: true as const } : {}) } : { s };
    case 'seg':
      return { s: choose(s, him, [m.a, m.b]), ...(s.role === him ? { go: true as const } : {}) };
    case 'hint':
      return s.role === me && m.turn === s.turn ? { s, hint: m.g ?? s.g } : { s };
    case 'help':
      return s.role === him && m.turn === s.turn ? { s, help: true } : { s };
    case 'ask':
      if (m.turn !== s.turn) return { s };
      // Both proposed it at once: that is agreement.
      return s.ask === me ? { s: swap(s), swapped: true, send: [{ t: 'ok', turn: s.turn }] } : { s: { ...s, ask: him }, asked: true };
    case 'ok':
      return m.turn === s.turn ? { s: swap(s), swapped: true } : { s };
    case 'nah':
      return m.turn === s.turn && s.ask ? { s: { ...s, ask: null }, ...(s.ask === me ? { refused: true as const } : {}) } : { s };
  }
}
