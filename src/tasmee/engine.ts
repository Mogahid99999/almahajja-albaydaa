/**
 * The تسميع engine as the session uses it: who may be asked by Quran Lab to share, opening
 * the model, and a passage as the words the follower and the judge work on.
 *
 * Sharing (Quran Lab's exemption of 2026-12-24, as the owner reported it): their «share your
 * recitations» sheet is turned OFF for women and for guests (gender unknown) through the SDK's
 * own setting; signed-in men are left exactly as the SDK treats them. It is never turned ON
 * from here: that would be consent given in the student's place. Telemetry is never touched.
 */
import { queryKeys } from '@/constants/queryKeys';
import { suraOf, suraStart } from '@/hifz/engine/quran';
import type { WordRef } from '@/hifz/wordMask';
import { queryClient } from '@/lib/queryClient';
import { loadQuranText } from '@/mushaf/text';

import { quranLabTasmee as ql, type QlModelInfo, type QlRefWord } from '../../modules/quranlab-tasmee';
import { engineOpened } from './held';
import type { JudgeWord } from './judge';

/** The readout's preset for madd sites and word thresholds (owner 2026-12-23). */
export const SITE_PRESET = 'strict';

export type Who = { isGuest?: boolean; gender?: string | null } | null | undefined;
/** Only a signed-in man keeps Quran Lab's sheet. */
export const sharingAllowed = (u: Who): boolean => !!u && u.isGuest === false && u.gender === 'male';
export const whoNow = (): Who => queryClient.getQueryData<Who>(queryKeys.currentUser);

let model: Promise<QlModelInfo> | null = null;
let info: QlModelInfo | null = null;
/** Why the engine first refused. Asked again before the app is reopened it only says that it was asked before. */
let refused: unknown = null;
const asRefused = (e: unknown): never => {
  if (refused && /already has a TajweedClient/i.test(String((e as { message?: unknown } | null)?.message ?? e))) throw refused;
  refused = e;
  throw e;
};
/** The model's facts once it is open (token names, the ids that are not sounds). */
export const modelInfo = (): QlModelInfo | null => info;

/**
 * Opens the model (downloading it the first time). For a woman or a guest Quran Lab's sharing
 * is turned off first, and once more after the model is open: the SDK only knows whether it
 * offers sharing once its licence has been read. If it cannot be turned off, the engine is not used.
 */
export async function engineReady(u: Who): Promise<QlModelInfo> {
  if (!ql) throw new Error('unsupported');
  engineOpened();
  const off = !sharingAllowed(u);
  const done = off ? await ql.sharingOff().catch(asRefused) : true;
  model ??= ql.prepare().catch((e) => {
    model = null;
    return asRefused(e);
  });
  info = await model;
  if (off && !done) await ql.sharingOff();
  return info;
}

/**
 * One word of the passage as recited. `g`, `w`: the word of the page it shows (ayah, position
 * in the approved text). Usually one to one; the opening letters («الٓمٓ») are one word on the
 * page and several here. `also`: marks of the page that are not recited («۞», «۩»), shown with it.
 */
export type PassageWord = JudgeWord & { g: number; w: number; text: string; also?: WordRef[] };

const LETTER = /[\u0621-\u064A\u0671]/;
const refs = new Map<number, QlRefWord[]>();
/** Waits before asking again for an ayah's words. */
const AGAIN_MS = [1000, 3000];
/**
 * An ayah's words from the engine. The first asking ever downloads them, and that can fail on a
 * weak connection right after the model came down (first day on the store, 2026-12-26: the same
 * phone had them a minute later); asking again fetches what is missing, so he need not start over.
 */
async function askReference(surah: number, ayah: number): Promise<QlRefWord[]> {
  for (let i = 0; ; i++) {
    try {
      return await ql!.reference(surah, ayah);
    } catch (e) {
      if (i >= AGAIN_MS.length) throw e;
      await new Promise((r) => setTimeout(r, AGAIN_MS[i]));
    }
  }
}

/** The words of ayat a..b (global indices), in order. Throws 'passage_mismatch' when the page and the reference disagree. */
export async function loadPassage(a: number, b: number): Promise<PassageWord[]> {
  if (!ql || !info) throw new Error('unsupported');
  const text = await loadQuranText();
  const skip = new Set([info.blank, info.wordBar]);
  const clean = (u: number[]) => u.filter((x) => !skip.has(x));
  const out: PassageWord[] = [];
  for (let g = a; g <= b; g++) {
    const s = suraOf(g);
    const ref = refs.get(g) ?? (await askReference(s + 1, g - suraStart(s) + 1));
    refs.set(g, ref);
    out.push(...ayahWords(g, text[g].split(' '), ref, clean));
  }
  return out;
}

/** Pure: one ayah's page words against its reference words. */
export function ayahWords(g: number, line: readonly string[], ref: readonly QlRefWord[], clean: (u: number[]) => number[] = (u) => u): PassageWord[] {
  const said = line.map((t, w) => ({ t, w })).filter((x) => LETTER.test(x.t));
  // The opening letters are the ayah's first word on the page and one word per letter name in the reference.
  const more = ref.length - said.length;
  if (more < 0 || !said.length) throw new Error('passage_mismatch');
  const marksBefore = (i: number): WordRef[] => {
    const from = i ? said[i - 1].w + 1 : 0;
    const to = i === said.length - 1 ? line.length - 1 : said[i].w - 1;
    const L: WordRef[] = [];
    for (let w = from; w <= to; w++) if (w !== said[i].w) L.push([g, w]);
    return L;
  };
  return ref.map((r, k) => {
    const i = Math.max(0, k - more);
    const forms: number[][] = [clean(r.units)];
    const seen = new Map([[forms[0].join(','), 0]]);
    // Per form: may the next word follow it directly (a legal form with end = WASL).
    const wasl: boolean[] = [false];
    for (const f of r.forms) {
      const units = clean(f.units);
      const key = units.join(',');
      const at = seen.get(key);
      if (at === undefined) {
        seen.set(key, forms.length);
        forms.push(units);
        wasl.push(f.end === 'WASL');
      } else if (f.end === 'WASL') wasl[at] = true;
    }
    const also = k === 0 || k > more ? marksBefore(i) : [];
    return {
      g,
      w: said[i].w,
      text: said[i].t,
      ...(also.length ? { also } : null),
      ayah: g,
      forms,
      wasl,
      madd: r.madd.map((m) => ({ unit: m.unit, maddClass: m.maddClass, accepted: m.accepted })),
    };
  });
}

/** For tests. */
export function resetEngine(): void {
  refused = null;
  model = null;
  info = null;
  refs.clear();
}
