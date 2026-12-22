/** «معًا» in words. Companions are of one gender, so the student's own decides both. */
import type { Target } from '../engine/metrics';
import { targetText } from '../model/targets';
import { nFaces, nMin } from '../model/words';
import type { FeedItem, Mate, SharedGoal, WardSt } from './types';

/** The one who says it and the one it is said of: masculine, feminine. */
export const by = (girl: boolean, m: string, f: string): string => (girl ? f : m);
export const firstName = (name: string): string => name.trim().split(/\s+/)[0].replace(/^عبد$/, name.trim().split(/\s+/).slice(0, 2).join(' '));
export const myWard = (w: WardSt): string => ['لم تبدأ بعد', 'بدأت وردك', 'أتممت وردك'][w];
export const hisWard = (w: WardSt | null, girl: boolean): string =>
  w === null ? by(girl, 'لا يُظهره', 'لا تُظهره') : [by(girl, 'لم يبدأ بعد', 'لم تبدأ بعد'), by(girl, 'بدأ ورده', 'بدأت وردها'), by(girl, 'أتم ورده', 'أتمت وردها')][w];
export const WARD_ICON = ['clock', 'book-open', 'check'] as const;

export const RX = ['تقبّل الله منك', 'ثبّتك الله', 'بارك الله في همتك'] as const;
export const CHEERS = ['أعانك الله على وردك', 'بقي القليل، نكمله معًا', 'ثبّتك الله، أحسنت'] as const;

export const targetOf = (g: Pick<SharedGoal, 'v' | 'a' | 'b' | 'k'>): Target => ({ m: g.v, n: g.k ?? 1, ...(g.a === undefined ? {} : { seg: [g.a, g.b!] }) });
export const goalName = (g: Pick<SharedGoal, 'v' | 'a' | 'b' | 'k'>): string => targetText(targetOf(g));
export const goalEnd = (g: SharedGoal): number => (g.from ?? 0) + g.days - 1;
export const goalDone = (g: SharedGoal): boolean => g.st === 'on' && (g.m === 'co' ? g.all === 100 : g.me === 100 && g.him === 100);

export function feedText(x: FeedItem, mate: Mate, goals: readonly SharedGoal[], girl: boolean): string {
  const him = firstName(mate.name);
  const g = x.ref ? goals.find((o) => o.id === x.ref) : undefined;
  if (x.k === 'start') return 'بدأتما رفقة القرآن';
  if (x.k === 'goal') return g ? `اتفقتما على: ${goalName(g)}` : 'اتفقتما على هدف مشترك';
  if (x.k === 'pair') return `سمّعتما معًا ${nMin(Number(x.t))}`;
  if (x.k === 'done') return x.by === 'me' ? 'أتممت وردك' : `${by(girl, 'أتم', 'أتمت')} ${him} ${by(girl, 'ورده', 'وردها')}`;
  if (x.k === 'rem') return x.by === 'me' ? `ذكّرت ${him} ${by(girl, 'بورده', 'بوردها')}` : `${by(girl, 'ذكّرك', 'ذكّرتك')} ${him} بوردك`;
  return `${x.by === 'me' ? 'أنت' : him}: «${x.t}»${g ? ` عن ${goalName(g)}` : ''}`;
}

/** Pages to the nearest half, as everyone else sees them. */
export const half = (v: number): number => Math.round(v * 2) / 2;
export function halves(v: number): string {
  const h = half(v);
  if (h < 0.5) return v < 0.05 ? 'لا شيء بعد' : 'أقل من نصف وجه';
  if (h === 0.5) return 'نصف وجه';
  if (Number.isInteger(h)) return nFaces(h);
  if (h === 1.5) return 'وجه ونصف';
  if (h === 2.5) return 'وجهان ونصف';
  return `${nFaces(Math.floor(h))} ونصف`;
}
