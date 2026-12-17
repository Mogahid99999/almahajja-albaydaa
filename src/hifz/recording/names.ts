/**
 * The name of a recording is all that is left of it after the app is removed:
 * 2026-12-17_1430_067-الملك-001_067-الملك-030_ab12c.aac
 * the day, the time, the passage, and the first letters of its own number.
 */
import { AYAH_COUNT, suraOf, suraStart } from '../engine/quran';
import { dayOf, nOf, suraName } from '../model/words';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const place = (g: number) => `${pad(suraOf(g) + 1, 3)}-${suraName(suraOf(g)).replace(/\s+/g, '-')}-${pad(nOf(g), 3)}`;

export function fileName(x: { id: string; a: number; b: number; at: number }): string {
  const d = new Date(x.at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}_${place(x.a)}${x.b === x.a ? '' : `_${place(x.b)}`}_${x.id.replace(/-/g, '').slice(-5)}.aac`;
}
export type Named = { a: number; b: number; at: number; day: number; tail: string };
/** Read by its numbers alone, so a changed spelling of a sura does not matter. Null: not one of ours. */
export function readName(name: string): Named | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)_(\d\d)(\d\d)_(\d{3})-[^_]+-(\d{3})(?:_(\d{3})-[^_]+-(\d{3}))?_([0-9a-z]{5})(?: ?\(\d+\))?\.aac$/i.exec(name);
  if (!m) return null;
  const at = (s: string, n: string): number => {
    const [i, k] = [+s - 1, +n];
    if (i < 0 || i > 113 || k < 1) return -1;
    const g = suraStart(i) + k - 1;
    return g < (i === 113 ? AYAH_COUNT : suraStart(i + 1)) ? g : -1;
  };
  const a = at(m[6], m[7]);
  const b = m[8] ? at(m[8], m[9]) : a;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (a < 0 || b < a || Number.isNaN(d.getTime()) || d.getDate() !== +m[3]) return null;
  return { a, b, at: d.getTime(), day: dayOf(d), tail: m[10].toLowerCase() };
}
