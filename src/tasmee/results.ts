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
/** One row: the word (the first of them, when several were revealed together), what happened, where. */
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

export function summarize(t: TakeResult): Summary {
  const name = (id: number) => t.tokens[id] ?? '';
  const kinds = kindsOf(t);
  const peeked = new Set(t.peeked);
  const items: Item[] = [];
  t.words.forEach((w, k) => {
    const kind = kinds[k];
    if (!kind) return;
    const row = (kd: NoteKind, reason: string) => items.push({ kind: kd, k, ks: [k], word: w.text, reason, place: placeOf(w.g), g: w.g });
    if (kind === 'hifz') {
      if (peeked.has(k)) {
        // Words revealed together (an ayah, or one after another) are one note.
        const last = items[items.length - 1];
        if (last?.kind === 'hifz' && last.g === w.g && peeked.has(last.k) && last.ks[last.ks.length - 1] === k - 1) {
          last.ks.push(k);
          last.reason = `كشفت ${nWordsObj(last.ks.length)} من هنا`;
        } else row('hifz', 'كشفتها');
      } else row('hifz', w.mark === 'skipped' ? 'تركتها' : w.mark === 'wrong' ? 'قرأت كلمة أخرى مكانها' : 'تعثّرت فيها ثم صحّحتها');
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
