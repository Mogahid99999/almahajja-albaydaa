/**
 * The reason behind a word's mark, in Arabic, for the student (owner 2026-12-23:
 * «يجب ان يتم توضيحها للطالب، انه يرجح انه اخطأ في كذا وكذا»).
 *
 * Built from the follower's edits (expected unit vs heard unit) and the engine's
 * unit names: Arabic letters for consonants, a/i/u for short vowels, aa/ii/uu for
 * long ones. Always worded as likely («يُرجَّح»), never as a ruling: the engine can
 * be wrong, and Quran Lab's terms ask that its output not be presented as one.
 */
import type { Edit, WordMark } from './follow';

const SHORT: Record<string, string> = { a: 'الفتحة', i: 'الكسرة', u: 'الضمة' };
const LONG: Record<string, string> = { aa: 'مدّ الألف', ii: 'مدّ الياء', uu: 'مدّ الواو' };

const isShort = (n: string) => n in SHORT;
const isLong = (n: string) => n in LONG;
const isVowel = (n: string) => isShort(n) || isLong(n);

function sound(n: string): string {
  if (isShort(n)) return SHORT[n];
  if (isLong(n)) return LONG[n];
  if (/^[\u0600-\u06FF]$/.test(n)) return `«${n === 'ء' ? 'الهمزة' : n}»`;
  return 'صوتًا آخر';
}

/** One edit → one short phrase (without the «يُرجَّح أنك» opening). */
export function explainEdit(e: Edit, name: (id: number) => string): string {
  if (e.kind === 'sub') {
    const exp = name(e.exp);
    const got = name(e.got);
    if (isLong(exp) && isShort(got) && exp[0] === got) return `قصّرت ${LONG[exp]}`;
    if (isShort(exp) && isLong(got) && got[0] === exp) return `مددت حرفًا حقّه القِصَر (${SHORT[exp]})`;
    if (isVowel(exp) && isVowel(got)) return `نطقت ${sound(got)} مكان ${sound(exp)}`;
    if (!isVowel(exp) && !isVowel(got)) return `نطقت ${sound(got)} مكان ${sound(exp)}`;
    return `غيّرت صوت ${sound(exp)}`;
  }
  if (e.kind === 'del') {
    const exp = name(e.exp);
    if (isLong(exp)) return `أسقطت ${LONG[exp]}`;
    if (isShort(exp)) return `أسقطت ${SHORT[exp]}`;
    return `لم يظهر حرف ${sound(exp)}`;
  }
  const got = name(e.got);
  if (isVowel(got)) return `زدت ${sound(got)}`;
  return `زدت حرف ${sound(got)}`;
}

/** The sentence shown when the student taps a marked word. null for ok/pending/current. */
export function explainWord(mark: WordMark, edits: readonly Edit[], name: (id: number) => string): string | null {
  if (mark === 'skipped') return 'يُرجَّح أنك تركت هذه الكلمة.';
  if (mark !== 'slip' && mark !== 'wrong') return null;
  const phrases = [...new Set(edits.map((e) => explainEdit(e, name)))];
  if (mark === 'wrong' && phrases.length > 2) return 'يُرجَّح أنك قرأت كلمة أخرى مكان هذه الكلمة.';
  if (!phrases.length) return 'يُرجَّح أن في هذه الكلمة اختلافًا عن المحفوظ، راجعها.';
  return `يُرجَّح أنك ${phrases.join('، و')}.`;
}

/** Shown under every explanation. */
export const AI_NOTE = 'تنبيه آلي وقد يخطئ؛ والمرجع المصحف والشيخ.';
