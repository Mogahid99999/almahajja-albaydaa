// What the admin changes from the app, and the numbers of the capacity report
// (docs/HIFZ-PAIR-SESSION-CAPACITY.md §3, §6–§8). All live in the state file on
// our disk, so a change needs no new build: POST `set` with only what differs.

const MIN = 60_000;

export const K = {
  session: 45 * MIN, // a session, and the warning the phone gives before its end is its own
  queueMax: 40, // pairs waiting
  waitMax: 30 * MIN, // a lecture is not counted in it
  answer: 5 * MIN, // the other never came
  keep: 2 * MIN, // app closed: after this, absent
  grace: MIN, // told that the turn came
  call: 10_000, // both phones answer by themselves
  nobody: MIN, // a room nobody entered
  alone: 2 * MIN, // only one ever entered
  dropOne: 3 * MIN,
  dropBoth: MIN,
  kill: 10_000, // emergency: time to save on the phones
  afterLecture: 3 * MIN,
  lectureLost: 15_000, // no answer about lectures for this long: no one starts
  late: 30 * MIN, // a lecture so late holds nobody back
  pace: 20_000,
  slow: MIN,
  cores: 4,
  perSession: 0.04, // cores, rounded up from 0.027–0.037 measured
  caution: 0.7,
  stop: 0.78,
  calm: 3 * MIN, // under `caution` this long before opening again
  recover: 5 * MIN, // and then one pair a minute for this long
  peak: 0.9,
  steal: 0.05,
  memMb: 1500,
  drops: 50,
  loss: 0.03,
  blind: MIN, // a load reading missing for this long
  cut: 4, // seats taken away until tomorrow when the sound was bad
  bitrate: 24_000,
};
export type Numbers = typeof K;

/** Closed from and to (ms), by the admin ahead of time. */
export interface Window {
  from: number;
  to: number;
}

export interface Settings {
  on: boolean;
  msg: string; // what the students read while closed; empty: the app's own words
  cap: number;
  windows: Window[];
  big: string[]; // lectures the admin expects to be crowded: `item@day`
  k: Partial<Numbers>;
}

export const settings0 = (): Settings => ({ on: true, msg: '', cap: 8, windows: [], big: [], k: {} });

/** What of `raw` is sound, over `now`. Unknown and senseless values are left out. */
export function mergeSettings(now: Settings, raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const s: Settings = { ...now, k: { ...now.k } };
  if (typeof r.on === 'boolean') s.on = r.on;
  if (typeof r.msg === 'string') s.msg = r.msg.trim().slice(0, 200);
  if (typeof r.cap === 'number' && Number.isInteger(r.cap) && r.cap >= 1 && r.cap <= 60) s.cap = r.cap;
  if (Array.isArray(r.windows))
    s.windows = r.windows
      .filter((w): w is Window => Number.isFinite(w?.from) && Number.isFinite(w?.to) && w.to > w.from)
      .map(({ from, to }) => ({ from, to }))
      .slice(0, 20);
  if (Array.isArray(r.big)) s.big = r.big.filter((x): x is string => typeof x === 'string' && x.length <= 80).slice(0, 50);
  if (r.k && typeof r.k === 'object')
    for (const [n, v] of Object.entries(r.k))
      if (n in K && typeof v === 'number' && Number.isFinite(v) && v >= 0) s.k[n as keyof Numbers] = v;
  return s;
}
