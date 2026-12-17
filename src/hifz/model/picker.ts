/**
 * Choosing a passage (prototype: f.js «اختيار المقطع»): one state, pure steps.
 * Suras and ayah numbers as the student sees them: sura index from 0, ayat from 1.
 */
import { fold, toLatinDigits } from '@/mushaf/quran';

import { RUB, suraOf, suraStart } from '../engine/quran';
import { findText, letterCount, type TextHit } from '../engine/search';
import { has, norm, size, both, type Segs } from '../engine/segs';
import { ar, ayahCount, juzNo, juzSeg, nAyat, nOf, pageNo, pageSeg, rubSeg, suraName } from './words';

/** What the choice is for. */
export type PickFor = 'new' | 'review' | 'test' | 're' | 'goal' | 'date' | 'ow' | 'note' | 'mate';
export type Start = 'new' | 'review' | 'test';
export const isStart = (k: PickFor): k is Start => k === 'new' || k === 'review' || k === 'test';
export type Tab = 'sura' | 'juz' | 'page';
export type By = 'touch' | 'num' | 'find';

export type Pick = {
  k: PickFor;
  q: string;
  m: Tab | 'cust';
  /** Open sura, −1: the list. */
  s: number;
  part: boolean;
  f: number;
  t: number;
  by: By;
  /** The end being set. */
  at: '' | 'f' | 't';
  msg: string;
  nf: string;
  nl: string;
  aq: string;
  /** Open juz, 0: the list. */
  j: number;
  all: boolean;
  rubs: number[];
  p1: number;
  p2: number;
  /** Across suras: from sura s ayah f to sura s2 ayah t. */
  s2: number;
};

export const digits = toLatinDigits;
const numbers = (p: Pick): Pick => ({ ...p, nf: ar(p.f), nl: ar(p.t) });

/** `first`: the suggestion, so pages open where the student is. */
export function newPick(k: PickFor, first: readonly [number, number] | null, by: By = 'touch'): Pick {
  return {
    k, by, q: '', m: 'sura', s: -1, part: false, f: 1, t: 1, at: '', msg: '', nf: '', nl: '', aq: '', j: 0, all: false, rubs: [],
    p1: first ? pageNo(first[0]) : 1, p2: first ? pageNo(first[1]) : 1, s2: 0,
  };
}
export const isDeep = (p: Pick): boolean => p.m === 'cust' || (p.m === 'sura' && p.s >= 0) || (p.m === 'juz' && p.j > 0);

export type Picked = { L?: Segs; bad?: string; /** The two ends can be swapped. */ swap?: boolean };
const BACKWARDS: Picked = { bad: 'النهاية قبل البداية، فلا يصح هذا المقطع.', swap: true };
export function picked(p: Pick): Picked {
  if (p.m === 'juz') return !p.j ? {} : p.all ? { L: [juzSeg(p.j)] } : p.rubs.length ? { L: norm(p.rubs.map(rubSeg)) } : {};
  if (p.m === 'page') return p.p2 < p.p1 ? BACKWARDS : { L: [[pageSeg(p.p1)[0], pageSeg(p.p2)[1]]] };
  if (p.m === 'cust') {
    const a = suraStart(p.s) + p.f - 1;
    const b = suraStart(p.s2) + p.t - 1;
    return a > b ? BACKWARDS : { L: [[a, b]] };
  }
  if (p.s < 0) return {};
  const o = suraStart(p.s);
  const n = ayahCount(p.s);
  const one = p.k === 'note';
  if (p.part && p.by === 'num') {
    if (!p.nf.trim() || (!one && !p.nl.trim())) return { bad: one ? 'اكتب رقم الآية.' : 'اكتب رقم البداية ورقم النهاية.' };
    const f = Number(digits(p.nf));
    const t = one ? f : Number(digits(p.nl));
    if (![f, t].every((x) => Number.isInteger(x) && x >= 1 && x <= n)) return { bad: `سورة ${suraName(p.s)} ${nAyat(n)}. اكتب رقمًا من ١ إلى ${ar(n)}.` };
    return f > t ? BACKWARDS : { L: [[o + f - 1, o + t - 1]] };
  }
  return { L: [[o + p.f - 1, o + p.t - 1]] };
}

// ── Steps ──
export function openSura(p: Pick, s: number, K: Segs): Pick {
  const n = ayahCount(s);
  const x: Pick = { ...p, m: 'sura', s, s2: s, at: '', msg: '', aq: '', q: '', f: 1, t: n, part: p.k === 'note' || (p.k === 'new' && n > 20) };
  if (p.k === 'note') return numbers({ ...x, t: 1, at: 'f' });
  if (x.part) {
    let f = 0;
    while (f < n && has(K, suraStart(s) + f)) f++;
    x.f = f < n ? f + 1 : 1;
    x.t = Math.min(n, x.f + 4);
  }
  return numbers(x);
}
/** An ayah found by searching: the start, then the end is asked for. */
export function openAyah(p: Pick, g: number, K: Segs): Pick {
  const n = nOf(g);
  const note = p.k === 'note';
  return numbers({
    ...openSura(p, suraOf(g), K), part: true, f: n, t: n, at: note ? '' : 't', by: 'touch',
    msg: note ? `اخترت الآية ${ar(n)}.` : `البداية الآية ${ar(n)}. المس آية النهاية، أو ابدأ بها وحدها.`,
  });
}
/** Open a passage where it belongs: its sura, its juz and quarters, or across suras. */
export function openPassage(p: Pick, a: number, b: number): Pick {
  const s = suraOf(a);
  const x: Pick = { ...p, s, s2: suraOf(b), f: nOf(a), t: nOf(b), p1: pageNo(a), p2: pageNo(b), msg: '', at: '', by: 'touch', q: '' };
  if (x.s2 === s) return numbers({ ...x, m: 'sura', part: !(x.f === 1 && x.t === ayahCount(s)) });
  const j = juzNo(a);
  const rubs = Array.from({ length: 8 }, (_, i) => (j - 1) * 8 + i).filter((r) => rubSeg(r)[0] >= a && rubSeg(r)[1] <= b);
  if (rubs.length && rubSeg(rubs[0])[0] === a && rubSeg(rubs[rubs.length - 1])[1] === b)
    return { ...x, m: 'juz', j, all: rubs.length === 8, rubs: rubs.length === 8 ? [] : rubs };
  return { ...x, m: 'cust' };
}
export const setTab = (p: Pick, m: Tab): Pick => ({ ...p, m, msg: '', s: -1, j: 0, q: '', p2: Math.max(p.p1, p.p2) });
export const wholeSura = (p: Pick): Pick => numbers({ ...p, part: false, f: 1, t: ayahCount(p.s) });
export const partOfSura = (p: Pick): Pick =>
  p.part ? p : numbers({ ...p, part: true, at: '', msg: '', f: 1, t: Math.min(5, ayahCount(p.s)) });
export const setBy = (p: Pick, by: By): Pick => numbers({ ...p, by, msg: '', aq: '', at: p.at === 't' ? '' : p.at });
export const setEnd = (p: Pick, at: 'f' | 't'): Pick => ({
  ...p, at, msg: p.k === 'note' ? '' : `${p.by === 'find' ? 'ابحث عن' : 'المس'} ${at === 'f' ? 'آية البداية الجديدة.' : 'آية النهاية الجديدة.'}`,
});
const CHANGE = 'لتغييره المس «من» أو «إلى».';
export function tapAyah(p: Pick, n: number): Pick {
  if (p.k === 'note') return numbers({ ...p, f: n, t: n, at: '', msg: `اخترت الآية ${ar(n)}.` });
  if (p.at === 't')
    return n < p.f
      ? numbers({ ...p, f: n, t: n, msg: `الآية ${ar(n)} قبل البداية، فصارت هي البداية. المس آية النهاية.` })
      : numbers({ ...p, t: n, at: '', msg: `من ${ar(p.f)} إلى ${ar(n)}. ${CHANGE}` });
  if (p.at === 'f' && n <= p.t) return numbers({ ...p, f: n, at: '', msg: `من ${ar(n)} إلى ${ar(p.t)}. ${CHANGE}` });
  return numbers({ ...p, f: n, t: n, at: 't', msg: '' });
}
/** An ayah found inside the open sura. */
export function foundInSura(p: Pick, g: number): Pick {
  const x = tapAyah({ ...p, msg: '' }, nOf(g));
  return { ...x, aq: '', msg: x.at === 't' && !x.msg ? `البداية الآية ${ar(x.f)}. ابحث عن آية النهاية، أو ابدأ بها وحدها.` : x.msg };
}
export function setCount(p: Pick, x: number): Pick {
  const f = Math.min(p.f, Math.max(1, ayahCount(p.s) - x + 1));
  return numbers({ ...p, f, t: Math.min(ayahCount(p.s), f + x - 1), at: '', msg: '' });
}
export const typeNumber = (p: Pick, k: 'nf' | 'nl', v: string): Pick => {
  const x = { ...p, [k]: v };
  const L = picked(x).L;
  return L ? { ...x, f: nOf(L[0][0]), t: nOf(L[0][1]) } : x;
};
export const openJuz = (p: Pick, j: number): Pick => ({ ...p, m: 'juz', j, all: p.k !== 'new', rubs: [], q: '', msg: '' });
export function tapHizb(p: Pick, h: number): Pick {
  const L = [0, 1, 2, 3].map((x) => (h - 1) * 4 + x);
  const rest = p.rubs.filter((x) => !L.includes(x));
  return { ...p, all: false, rubs: L.every((x) => p.rubs.includes(x)) ? rest : [...rest, ...L] };
}
export const tapRub = (p: Pick, r: number): Pick => ({ ...p, all: false, rubs: p.rubs.includes(r) ? p.rubs.filter((x) => x !== r) : [...p.rubs, r] });
export const openHizb = (p: Pick, h: number): Pick => tapHizb({ ...openJuz(p, Math.ceil(h / 2)), all: false }, h);
export function setPageFrom(p: Pick, n: number): Pick {
  return p.p2 < n ? { ...p, p1: n, p2: n, msg: `نُقلت النهاية إلى صفحة ${ar(n)} لأنها كانت قبل البداية.` } : { ...p, p1: n, msg: '' };
}
export const setPageCount = (p: Pick, x: number): Pick => {
  const p1 = Math.min(p.p1, 605 - x);
  return { ...p, p1, p2: p1 + x - 1, msg: '' };
};
export const acrossSuras = (p: Pick): Pick => ({ ...p, f: p.part ? p.f : 1, m: 'cust', s2: p.s + 1, t: ayahCount(p.s + 1) });
export function swapEnds(p: Pick): Pick {
  if (p.m === 'page') return { ...p, p1: p.p2, p2: p.p1 };
  if (p.m === 'cust') return { ...p, s: p.s2, f: p.t, s2: p.s, t: p.f };
  return numbers({ ...p, f: Number(digits(p.nl)), t: Number(digits(p.nf)) });
}
export const clearChoice = (p: Pick): Pick => (p.m === 'juz' ? { ...p, all: false, rubs: [], msg: '' } : { ...p, s: -1, q: '', msg: '' });
/** One step back inside the screen; null when going back leaves it. */
export function back(p: Pick): Pick | null {
  if (!isDeep(p)) return p.q.trim() ? { ...p, q: '' } : null;
  if (p.m === 'juz') return { ...p, j: 0, rubs: [] };
  if (p.m === 'cust') {
    const n = ayahCount(p.s);
    return numbers({ ...p, m: 'sura', s2: p.s, f: 1, t: p.part ? Math.min(5, n) : n });
  }
  return { ...p, s: -1 };
}
/** The line above the ayah grid: what to do now. */
export function hint(p: Pick): string {
  if (p.by === 'num') return picked(p).bad ?? (p.k === 'note' ? 'اكتب رقم الآية، ثم اخترها.' : 'اكتب الرقمين، ثم ابدأ.');
  if (p.msg) return p.msg;
  const v = p.by === 'find' ? 'ابحث عن' : 'المس';
  if (p.k === 'note') return `${v} الآية.`;
  if (p.at === 'f') return `${v} آية البداية.`;
  if (p.at === 't') return `البداية الآية ${ar(p.f)}. ${v} الآن آية النهاية.`;
  return `${v} آية البداية، ثم آية النهاية.`;
}
/** Named as it was chosen: the juz or hizb, even when it lies inside one sura. */
export function chosenName(p: Pick, L: Segs, passages: (L: Segs) => string): string {
  if (p.m === 'juz' && L.length === 1) {
    const [a, b] = L[0];
    if (a === juzSeg(p.j)[0] && b === juzSeg(p.j)[1]) return `الجزء ${ar(p.j)}`;
    const r = RUB.indexOf(a);
    if (r >= 0 && r % 4 === 0 && b === rubSeg(r + 3)[1]) return `الحزب ${ar(r / 4 + 1)}`;
  }
  return passages(L);
}

// ── Searching ──
export const suraMatches = (q: string): number[] => {
  const f = fold(q);
  const n = digits(f);
  return Array.from({ length: 114 }, (_, i) => i).filter((i) => !f || fold(suraName(i)).includes(f) || String(i + 1) === n);
};
function suraNamed(q: string): number | undefined {
  const f = fold(q);
  if (!f) return undefined;
  const all = suraMatches(q);
  return all.find((i) => fold(suraName(i)) === f) ?? (f.length > 1 ? all.find((i) => fold(suraName(i)).includes(f)) : undefined);
}
/** A place without words found (x < 0): shown from its beginning. */
export type Hit = TextHit;
export type Results =
  | { t: 'juz' | 'hizb' | 'page'; n: number }
  | { t: 'ayah'; g: number }
  | { t: 'tooFew'; sura: number }
  | { t: 'list'; suras: number[]; ayat: Hit[]; short: boolean }
  | { t: 'none'; why: string };
export const SHOWN = 30;
export function search(text: readonly string[], raw: string, k: PickFor): Results {
  const q = digits(raw).trim();
  const unit = k !== 'note' && q.match(/^(?:ال)?(جزء|حزب|صفح[ةه])\s*(\d+)$/);
  if (unit) {
    const n = Number(unit[2]);
    const [t, max] = unit[1] === 'جزء' ? (['juz', 30] as const) : unit[1] === 'حزب' ? (['hizb', 60] as const) : (['page', 604] as const);
    return n >= 1 && n <= max ? { t, n } : { t: 'none', why: 'لا يوجد رقم كهذا.' };
  }
  const numbered = q.match(/^(.*\D)\s*(\d+)$/);
  const s = numbered ? suraNamed(numbered[1].replace(/(^|\s)(?:آية|اية|الآية|الاية)\s*$/, '')) : undefined;
  if (numbered && s !== undefined) {
    const n = Number(numbered[2]);
    return n >= 1 && n <= ayahCount(s) ? { t: 'ayah', g: suraStart(s) + n - 1 } : { t: 'tooFew', sura: s };
  }
  const suras = suraMatches(q);
  const letters = letterCount(q);
  const ayat = letters >= 3 ? findText(text, q) : [];
  if (!suras.length && !ayat.length)
    return { t: 'none', why: letters > 0 && letters < 3 ? 'اكتب ثلاثة أحرف على الأقل للبحث في الآيات.' : 'لا نتيجة. جرّب كلمة أو كلمتين متتاليتين من الآية.' };
  return { t: 'list', suras, ayat, short: letters < 3 };
}
export function searchInSura(text: readonly string[], raw: string, s: number): { hits: Hit[]; why?: string } {
  const q = digits(raw).trim();
  const n = ayahCount(s);
  const o = suraStart(s);
  if (!q) return { hits: [] };
  if (/^\d+$/.test(q)) return +q >= 1 && +q <= n ? { hits: [{ g: o + +q - 1, x: -1, y: -1 }] } : { hits: [], why: `سورة ${suraName(s)} ${nAyat(n)} فقط.` };
  if (letterCount(q) < 2) return { hits: [], why: 'اكتب حرفين على الأقل.' };
  const hits = findText(text, q, o, o + n - 1);
  return hits.length ? { hits } : { hits, why: 'لا نتيجة في هذه السورة.' };
}

// ── Several at once («أضف ما تحفظه», a cycle's choice) ──
export type Multi = { t: 'juz' | 'hizb' | 'sura'; j: number[]; h: number[]; s: number[]; x: Segs };
export const noMulti = (x: Segs = []): Multi => ({ t: 'juz', j: [], h: [], s: [], x });
export const multiSegs = (o: Multi): Segs =>
  norm([
    ...o.j.map(juzSeg),
    ...o.h.map((h): [number, number] => [rubSeg((h - 1) * 4)[0], rubSeg((h - 1) * 4 + 3)[1]]),
    ...o.s.map((s): [number, number] => [suraStart(s), suraStart(s + 1) - 1]),
    ...o.x,
  ]);
export const multiCount = (o: Multi): number => o.j.length + o.h.length + o.s.length + o.x.length;
export const ALL_JUZ: Multi = { ...noMulti(), j: Array.from({ length: 30 }, (_, i) => i + 1) };
export const isWhole = (K: Segs, [a, b]: readonly [number, number]): boolean => size(both(K, [[a, b]])) === b - a + 1;
