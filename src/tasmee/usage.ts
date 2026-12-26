/**
 * How much the smart تسميع is used, for the dashboard: numbers of the day, for everyone, like the
 * other Quran figures (src/quran/usage.ts). Never which ayat, which words, or what was heard.
 * Kept on the phone until the server has them. A batch keeps its id until it is taken, so one
 * that arrived without our knowing is not counted twice.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { sendTasmeeTouch, type TasmeeTouch } from '@/api/tasmeeAi';
import { today } from '@/quran/usage';

import { uuid } from './uuid';

const KEY = 'tasmee-usage';
export type TakeCount = { takes?: number; ayat?: number; words?: number; sec?: number; stops?: number; fails?: number };
const FIELDS = ['takes', 'ayat', 'words', 'sec', 'stops', 'fails'] as const;
type State = { d: Record<string, number[]>; out: TasmeeTouch | null };
let st: State = { d: {}, out: null };
let loaded: Promise<void> | null = null;
let busy: Promise<void> | null = null;

const add = (into: Record<string, number[]>, day: string, v: readonly number[]) => {
  const o = into[day] ?? FIELDS.map(() => 0);
  into[day] = o.map((n, i) => n + (v[i] ?? 0));
};
function load(): Promise<void> {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((t) => {
      const x = t ? (JSON.parse(t) as Partial<State>) : null;
      if (!x) return;
      for (const [k, v] of Object.entries(x.d ?? {})) add(st.d, k, v);
      st.out ??= x.out ?? null;
    })
    .catch(() => {});
  return loaded;
}
const save = () => AsyncStorage.setItem(KEY, JSON.stringify(st)).catch(() => {});

export async function noteTasmee(c: TakeCount, now = new Date()): Promise<void> {
  await load();
  add(st.d, String(today(now)), FIELDS.map((f) => Math.max(0, Math.round(c[f] ?? 0))));
  await save();
  await flushTasmeeUsage();
}
/** Sends what waits. Never throws. */
export function flushTasmeeUsage(): Promise<void> {
  busy ??= (async () => {
    await load();
    // What was being sent when the last try failed goes first, as it was.
    for (let i = 0; i < 3; i++) {
      if (!st.out) {
        const days = Object.keys(st.d).slice(0, 20);
        if (!days.length) return;
        st.out = { id: uuid(), d: days.map((k) => [Number(k), ...st.d[k]]) };
        for (const k of days) delete st.d[k];
        await save();
      }
      await sendTasmeeTouch(st.out);
      st.out = null;
      await save();
    }
  })().catch(() => {}).finally(() => { busy = null; });
  return busy;
}
/** Tests only. */
export const resetTasmeeUsage = (): void => {
  st = { d: {}, out: null };
  loaded = null;
  busy = null;
};
