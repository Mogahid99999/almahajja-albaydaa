/**
 * A finished take in the student's own words: a title, a line, and the notes in three groups.
 * Pure. Memorization notes are what happened (a word left out, another word said, a word
 * revealed); the two other groups are the model's likelihoods and always say «يُرجَّح».
 */
import { suraOf } from '@/hifz/engine/quran';
import { ar, cnt, nOf, pageNo, suraName } from '@/hifz/model/words';

import { explainTajweed, explainWord } from './explain';
import type { TakeResult } from './useListen';

export type NoteKind = 'hifz' | 'letters' | 'madd';
/**
 * One note: a word, or the words of one ayah that follow one another and went the same way
 * (left out together, revealed together…). `word` is what is shown of them, `k` the first.
 */
export type Item = { kind: NoteKind; k: number; ks: number[]; word: string; reason: string; place: string; g: number };
export type Summary = {
  title: string;
  lead: string;
  groups: { kind: NoteKind; title: string; items: Item[] }[];
  /** Every row, in the order of the passage: the review walks these. */
  items: Item[];
  clean: boolean;
};

export const CLEAN = 'لم يظهر خطأ في ما قرأت.';
const TITLES: Record<NoteKind, string> = { hifz: 'أخطاء في الحفظ', letters: 'يُرجَّح خطأ في النطق', madd: 'يُرجَّح خطأ في المد' };
export const kindTitle = (k: NoteKind): string => TITLES[k];
export const placeOf = (g: number): string => `سورة ${suraName(suraOf(g))}، الآية ${ar(nOf(g))}`;
const nWordsObj = (n: number) => cnt(n, 'كلمة واحدة', 'كلمتين', 'كلمات', 'كلمة');
const nPagesObj = (n: number) => cnt(n, 'صفحة واحدة', 'صفحتين', 'صفحات', 'صفحة');

/** What kind of note each word carries, the strongest first: memorization, then letters, then madd. */
export function kindsOf(t: TakeResult): (NoteKind | null)[] {
  const slip = new Set([...t.slips, ...t.peeked]);
  return t.words.map((w, k) => {
    if (k >= t.read) return null;
    if (slip.has(k) || w.mark === 'wrong' || w.mark === 'skipped') return 'hifz';
    if (w.mark === 'slip') return 'letters';
    return w.tajweed.some((n) => n.kind === 'madd') ? 'madd' : null;
  });
}

type Cause = 'peeked' | 'skipped' | 'wrong' | 'fixed' | 'told' | 'voiced';
/** What happened to the words of one memorization note, in the student's words. */
const HIFZ: Record<Cause, (n: number, whole: boolean) => string> = {
  skipped: (n, whole) => (whole ? 'تركت الآية كلها' : n === 1 ? 'تركتها' : `تركت ${nWordsObj(n)}`),
  peeked: (n, whole) => (whole ? 'كشفت الآية كلها' : n === 1 ? 'كشفتها' : `كشفت ${nWordsObj(n)}`),
  told: (n) => (n === 1 ? 'سكتَّ عندها ففُتح عليك' : `سكتَّ عندها ففُتح عليك في ${nWordsObj(n)}`),
  voiced: (n) => (n === 1 ? 'أخطأت فيها فصحّحها لك التطبيق' : 'أخطأت فيها فصحّحها لك التطبيق'),
  wrong: (n) => (n === 1 ? 'قرأت كلمة أخرى مكانها' : 'قرأت كلمات أخرى مكانها'),
  fixed: (n) => (n === 1 ? 'تعثّرت فيها ثم صحّحتها' : 'تعثّرت فيها ثم صحّحتها'),
};
/** A long run is shown by its two ends. */
const shownOf = (ws: string[]): string => (ws.length <= 4 ? ws.join(' ') : `${ws[0]} ${ws[1]} … ${ws[ws.length - 1]}`);

export function summarize(t: TakeResult): Summary {
  const name = (id: number) => t.tokens[id] ?? '';
  const kinds = kindsOf(t);
  const peeked = new Set(t.peeked);
  const told = new Set(t.told);
  const voiced = new Set(t.voiced);
  const inAyah = new Map<number, number>();
  for (const w of t.words) inAyah.set(w.g, (inAyah.get(w.g) ?? 0) + 1);
  const items: Item[] = [];
  /** The run of memorization notes being gathered, and what happened to its words. */
  let run: { item: Item; cause: Cause } | null = null;
  t.words.forEach((w, k) => {
    const kind = kinds[k];
    if (!kind) return;
    const row = (kd: NoteKind, reason: string): Item => {
      const item = { kind: kd, k, ks: [k], word: w.text, reason, place: placeOf(w.g), g: w.g };
      items.push(item);
      return item;
    };
    if (kind === 'hifz') {
      const cause: Cause = voiced.has(k) ? 'voiced' : told.has(k) ? 'told' : peeked.has(k) ? 'peeked' : w.mark === 'skipped' ? 'skipped' : w.mark === 'wrong' ? 'wrong' : 'fixed';
      // Words of one ayah, one after another, that went the same way are one note.
      const i = run?.item;
      if (run && i && run.cause === cause && i.g === w.g && i.ks[i.ks.length - 1] === k - 1) {
        i.ks.push(k);
        i.word = shownOf(i.ks.map((x) => t.words[x].text));
        i.reason = HIFZ[cause](i.ks.length, i.ks.length === inAyah.get(w.g));
      } else run = { item: row('hifz', HIFZ[cause](1, inAyah.get(w.g) === 1)), cause };
      return;
    }
    if (kind === 'letters') row('letters', explainWord('slip', w.edits, name) ?? 'يُرجَّح أن في هذه الكلمة اختلافًا عن المحفوظ، راجعها.');
    const madd = w.tajweed.find((n) => n.kind === 'madd');
    if (madd) row('madd', explainTajweed(madd, name));
  });

  const all = t.read >= t.words.length;
  const pages = t.words.length ? pageNo(t.b) - pageNo(t.a) + 1 : 0;
  const lastRead = t.words[Math.max(0, t.read - 1)];
  const title = !all && lastRead && t.read > 0 ? `توقفت عند ${placeOf(lastRead.g)}` : !all ? 'لم يُسمع شيء من المقطع' : items.length ? 'أتممت التسميع' : 'أحسنت، أتممت التسميع';
  const lead = all ? `قرأت ${nPagesObj(pages)} من حفظك.` : `قرأت ${nWordsObj(t.read)} من ${ar(t.words.length)}.`;
  const groups = (['hifz', 'letters', 'madd'] as const)
    .map((kind) => ({ kind, items: items.filter((i) => i.kind === kind) }))
    .filter((x) => x.items.length)
    .map((x) => ({ ...x, title: `${TITLES[x.kind]} (${ar(x.items.length)})` }));
  return { title, lead: t.read ? lead : 'لم تُقرأ كلمة بعد.', groups, items, clean: !items.length };
}

/** «ملاحظات التسميع: ١ في الحفظ، ٢ في النطق» — the line on the screen after the session. */
export function notesLine(s: Summary): string {
  const n = (k: NoteKind) => s.groups.find((x) => x.kind === k)?.items.length ?? 0;
  const parts = [n('hifz') && `${ar(n('hifz'))} في الحفظ`, n('letters') && `${ar(n('letters'))} في النطق`, n('madd') && `${ar(n('madd'))} في المد`].filter(Boolean);
  return `ملاحظات التسميع: ${parts.length ? parts.join('، ') : 'لم يظهر خطأ'}`;
}

/** The ayat of the memorization notes, each once. */
export const hifzAyat = (s: Summary): number[] => [...new Set(s.items.filter((i) => i.kind === 'hifz').map((i) => i.g))];

const letters = (s: string): number => s.match(/[\u0621-\u064A\u0671]/g)?.length ?? 1;
/**
 * How far into its ayah (0..1) a reciter should begin so that the note's first word is heard with
 * what leads to it: two words early, and a little more. 0: from the ayah's beginning.
 */
export function leadIn(t: TakeResult, i: Item): number {
  const ws = t.words.flatMap((w, k) => (w.g === i.g ? [{ k, n: letters(w.text) }] : []));
  const at = ws.findIndex((w) => w.k === i.k) - 2;
  if (at <= 0) return 0;
  const sum = (xs: typeof ws) => xs.reduce((n, w) => n + w.n, 0);
  return Math.max(0, sum(ws.slice(0, at)) / sum(ws) - 0.05);
}

/** The notes of one kind, ayah by ayah, in the order of the passage. */
export function byAyah(items: readonly Item[]): { g: number; place: string; items: Item[] }[] {
  const out: { g: number; place: string; items: Item[] }[] = [];
  for (const i of items) {
    const last = out[out.length - 1];
    if (last?.g === i.g) last.items.push(i);
    else out.push({ g: i.g, place: i.place, items: [i] });
  }
  return out;
}
