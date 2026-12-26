/**
 * The reason behind a word's mark, in Arabic, for the student (owner 2026-12-23:
 * «يجب ان يتم توضيحها للطالب، انه يرجح انه اخطأ في كذا وكذا»).
 *
 * Built from the follower's edits (expected unit vs heard unit) and the engine's
 * unit names: Arabic letters for consonants, a/i/u for short vowels, aa/ii/uu for
 * long ones. Always worded as likely («يُرجَّح»), never as a ruling: the engine can
 * be wrong, and Quran Lab's terms ask that its output not be presented as one.
 */
import { toArabicDigits as ar } from '@/lib/format';

import type { Edit, WordMark } from './follow';
import { EXPERIMENTAL_MADD, type TajweedNote } from './judge';

const SHORT: Record<string, string> = { a: 'الفتحة', i: 'الكسرة', u: 'الضمة' };
const LONG: Record<string, string> = { aa: 'مدّ الألف', ii: 'مدّ الياء', uu: 'مدّ الواو' };

const isShort = (n: string) => n in SHORT;
const isLong = (n: string) => n in LONG;
const isVowel = (n: string) => isShort(n) || isLong(n);

function sound(n: string): string {
  if (isShort(n)) return SHORT[n];
  if (isLong(n)) return LONG[n];
  if (n === 'ں') return 'غنّة الإخفاء';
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
    return `لم تُظهر حرف ${sound(exp)}`;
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

const MADD_NAME: Record<string, string> = {
  FIXED2: 'المد الطبيعي',
  MUTTASIL: 'المد المتصل',
  FREE: 'المد',
  LAZIM: 'المد اللازم',
};

const counts = (xs: readonly number[]) => {
  const u = [...new Set(xs)].sort((a, b) => a - b);
  if (!u.length) return '';
  if (u.length > 1 && u[u.length - 1] - u[0] === u.length - 1) return `من ${ar(u[0])} إلى ${ar(u[u.length - 1])} حركات`;
  return u.length === 1 ? (u[0] === 2 ? 'حركتان' : `${ar(u[0])} حركات`) : `${u.map(ar).join(' أو ')} حركات`;
};

/** One tajweed note → one sentence. */
export function explainTajweed(t: TajweedNote, name: (id: number) => string): string {
  if (t.kind === 'madd') {
    if (t.over) return 'يُرجَّح أنك أطلت المد عند الوقف فوق ست حركات، وهي أقصى ما يُمد إليه هنا.';
    const what = MADD_NAME[t.cls] ?? 'المد';
    const tag = EXPERIMENTAL_MADD.has(t.cls) ? ' (فحص تجريبي)' : '';
    const said = t.count === 2 ? 'نحو حركتين' : `نحو ${ar(t.count)} حركات`;
    const verb = t.accepted.length && t.count < Math.min(...t.accepted) ? 'قصّرت' : 'أطلت';
    return `يُرجَّح أنك ${verb} ${what}: قرأته ${said}، ومقداره هنا ${counts(t.accepted)}.${tag}`;
  }
  const tag = t.experimental ? ' (فحص تجريبي)' : '';
  return `يُرجَّح أن القلقلة لم تظهر في حرف «${name(t.letter)}».${tag}`;
}

/** What the automatic check covers, shown with the results (owner 2026-12-23: «سنوضح للطالب كل شيئ»). */
export const COVERAGE_NOTE =
  'يتحقّق التطبيق من الحفظ ومخارج الحروف والحركات ومقدار المد؛ أما الغنّة والإخفاء والإدغام والتفخيم والترقيق فتؤخذ عن شيخ.';

/** Shown under every explanation. */
/** Students who read otherwise («مَلِك») were told of a mistake, and one asked which reading the app follows (2026-12-26). */
export const RIWAYA = 'التسميع برواية حفص عن عاصم';
export const AI_NOTE = 'تنبيه آلي وقد يخطئ؛ فراجع المصحف، واعرض قراءتك على شيخ.';
