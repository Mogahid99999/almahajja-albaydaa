/**
 * The smart تسميع's settings, changed from the dashboard and reaching the phone without an
 * update (0195). What the server says is read here piece by piece: a value that is missing or
 * out of its bounds is replaced by the app's own, so a wrong setting cannot break a session.
 * The last answer is kept on the phone and holds offline. Until a first answer has come the
 * feature is off.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { getTasmeeRemote, type TasmeeTexts } from '@/api/tasmeeAi';

export type Remote = {
  id: number; on: boolean; ask: boolean; collect: boolean; lenient: 0 | 1 | 2; letters: boolean; madd: boolean;
  skip: readonly (readonly [number, number])[]; models: readonly string[]; ram: number; app: string; texts: TasmeeTexts;
  /** Systems it is closed on: 'android', 'ios'. */
  off: readonly string[];
};
export const OWN: Remote = { id: 0, on: false, ask: false, collect: false, lenient: 0, letters: true, madd: true, skip: [], models: [], ram: 0, app: '', texts: {}, off: [] };

const TEXTS = ['title', 'body', 'thanks', 'ready', 'stop'] as const;
/** Pure: anything into settings the app can work with. */
export function readRemote(raw: unknown): Remote {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return OWN;
  const r = raw as Record<string, unknown>;
  const yes = (k: 'on' | 'ask' | 'collect' | 'letters' | 'madd') => (typeof r[k] === 'boolean' ? (r[k] as boolean) : OWN[k]);
  const num = (k: string, hi: number) => (typeof r[k] === 'number' && (r[k] as number) >= 0 && (r[k] as number) <= hi ? (r[k] as number) : 0);
  const texts: TasmeeTexts = {};
  const t = (r.texts && typeof r.texts === 'object' ? r.texts : {}) as Record<string, unknown>;
  for (const k of TEXTS) if (typeof t[k] === 'string' && (t[k] as string).trim() && (t[k] as string).length <= 400) texts[k] = (t[k] as string).trim();
  return {
    id: num('id', 2e9),
    on: yes('on'), ask: yes('ask'), collect: yes('collect'), letters: yes('letters'), madd: yes('madd'),
    lenient: r.lenient === 1 || r.lenient === 2 ? r.lenient : 0,
    skip: Array.isArray(r.skip) ? r.skip.filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && Number.isInteger(x[1])).slice(0, 1000) : [],
    models: Array.isArray(r.models) ? r.models.filter((x): x is string => typeof x === 'string').slice(0, 200) : [],
    ram: num('ram', 16000),
    app: typeof r.app === 'string' && /^\d+(\.\d+){0,2}$/.test(r.app) ? r.app : '',
    texts,
    off: Array.isArray(r.off) ? r.off.filter((x) => x === 'android' || x === 'ios') : [],
  };
}

const older = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};
export type Phone = { model: string | null; ram: number | null; app: string | null; sys: string };
/** Pure: this phone is not one the feature was withdrawn from. What is not known of a phone is not held against it. */
export function phoneMay(r: Remote, p: Phone): boolean {
  if (r.off.includes(p.sys)) return false;
  const model = p.model?.trim().toLowerCase();
  if (model && r.models.some((m) => m.trim().toLowerCase() === model)) return false;
  if (r.ram && p.ram && p.ram < r.ram) return false;
  return !(r.app && p.app && older(p.app, r.app));
}
let phone: Phone | null = null;
export function thisPhone(): Phone {
  if (phone) return phone;
  try {
    const D = require('expo-device') as typeof import('expo-device');
    const C = (require('expo-constants') as typeof import('expo-constants')).default;
    phone = { model: D.modelName, ram: D.totalMemory ? Math.round(D.totalMemory / 1048576) : null, app: C.expoConfig?.version ?? null, sys: Platform.OS };
  } catch {
    phone = { model: null, ram: null, app: null, sys: Platform.OS };
  }
  return phone;
}

const KEY = 'tasmee-remote';
/** Asked for again at most this often. */
const EVERY_MS = 15 * 60_000;
export const useRemote = create<{ now: Remote }>(() => ({ now: OWN }));
/** The owner's trial build has no server to ask (report.ts, LOCAL). */
if (process.env.EXPO_PUBLIC_TASMEE_LOCAL === '1' && process.env.EXPO_PUBLIC_TASMEE_REPORT === '1') useRemote.setState({ now: { ...OWN, id: 1, on: true } });
export const remoteNow = (): Remote => useRemote.getState().now;

let kept: Promise<void> | null = null;
let askedAt = 0;
let asking: Promise<void> | null = null;
/** The settings kept on the phone, then the server's when the last answer is old. Never throws. */
export async function refreshRemote(force = false): Promise<void> {
  kept ??= AsyncStorage.getItem(KEY)
    .then((t) => { if (t && !remoteNow().id) useRemote.setState({ now: readRemote(JSON.parse(t)) }); })
    .catch(() => {});
  await kept;
  if (asking) return asking;
  if (!force && Date.now() - askedAt < EVERY_MS) return;
  asking = getTasmeeRemote()
    .then(async (raw) => {
      // No row, or a session that is not ready yet: what the phone has still holds.
      if (!raw || typeof raw !== 'object') return;
      askedAt = Date.now();
      const now = readRemote(raw);
      if (JSON.stringify(now) !== JSON.stringify(remoteNow())) useRemote.setState({ now });
      await AsyncStorage.setItem(KEY, JSON.stringify(now));
    })
    .catch(() => {})
    .finally(() => { asking = null; });
  return asking;
}
/** Tests only. */
export const resetRemote = (now: Remote = OWN): void => {
  kept = null;
  askedAt = 0;
  asking = null;
  phone = null;
  useRemote.setState({ now });
};
