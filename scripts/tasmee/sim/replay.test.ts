/**
 * What happens at a stop, tried on real recitation: the engine's own output for six reciters
 * (al-Fatiha and al-Baqarah 1–37) is cut word by word and put together again as a student would
 * recite — he leaves a word out or says another in its place, the app stops him, and he answers in
 * one of the ways students do. The app's own code follows it (Follower, step, blame), with the
 * timing of the session screen. Not part of `npm test`:
 *
 *   TASMEE_SIM_DATA=<folder of res files> npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/replay.test.ts"
 */
import * as fs from 'fs';
import * as path from 'path';

import { follow, type FollowWord } from '@/tasmee/follow';
import { blame, Follower, startLive, step, type LiveMode, type LiveState } from '@/tasmee/live';

const DATA = process.env.TASMEE_SIM_DATA ?? '';
const OUT = process.env.TASMEE_SIM_OUT ?? '';
/** The follower as it was before 2026-12-25 (nothing dropped at a stop), to compare. */
const OLD = !!process.env.TASMEE_SIM_OLD;
/** How many passages to try (all of them takes long). */
const MOST = Number(process.env.TASMEE_SIM_PASSAGES ?? 1e9);
const FULL = !!process.env.TASMEE_SIM_FULL;
const SKIP = new Set([0, 1]);
/** The session's own numbers. */
const CHUNK = 320;
const LATE = 380;
const REACT = 400;
const MODE: LiveMode = { hold: true, again: true, count: true, reveal: false };
const TRIES = 3;
/** The student: how fast he stops at a vibration, how long he thinks, how soon he answers the app's voice. */
const STOPS_IN = 350;
const THINKS = 1000;

type Tok = { id: number; ms: number };
type Word = FollowWord & { ayah: number; toks: Tok[] };
type Ref = { units: number[]; forms: { units: number[] }[] };
type Res = { reciter: string; surah: number; ayah: number; durationMs: number; tokens: { id: number; firstMs: number }[]; reference: Ref[] };

const clean = (u: number[]) => u.filter((x) => !SKIP.has(x));
function wordsOf(r: Res): Word[] | null {
  const ws = r.reference.map((x): Word => {
    const forms = [clean(x.units)];
    const seen = new Set([forms[0].join(',')]);
    for (const f of x.forms) {
      const u = clean(f.units);
      if (!seen.has(u.join(','))) { seen.add(u.join(',')); forms.push(u); }
    }
    return { forms, ayah: r.ayah, toks: [] };
  });
  const toks = r.tokens.filter((t) => !SKIP.has(t.id)).map((t) => ({ id: t.id, ms: t.firstMs }));
  const f = follow(ws, toks.map((t) => t.id));
  for (let k = 0; k < ws.length; k++) {
    const [a, b] = f.span[k] ?? [-1, -1];
    if (a < 0 || (f.marks[k] !== 'ok' && f.marks[k] !== 'slip')) return null; // the reciter himself was not followed cleanly here
    ws[k].toks = toks.slice(a, b + 1);
  }
  return ws;
}

/** These words said one after another from `at`, as the reciter said them; `lose`: the first sound is not heard. */
function utter(ws: Word[], ks: number[], at: number, lose = false): Tok[] {
  const out: Tok[] = [];
  let t = at;
  for (const k of ks) {
    const w = ws[k].toks;
    const t0 = w[0].ms;
    for (const x of w) out.push({ id: x.id, ms: t + (x.ms - t0) });
    t = out[out.length - 1].ms + 180;
  }
  return lose ? out.slice(1) : out;
}
const endOf = (u: Tok[], at: number) => (u.length ? u[u.length - 1].ms + 150 : at);

type Answer = 'word' | 'prev' | 'prev2' | 'ayah' | 'next';
type Case = { mistake: 'left out' | 'another word'; answer: Answer; lose: boolean; overlap: boolean };
type Outcome = { passedAt: number; voices: number; finished: boolean };

function run(ws: Word[], k: number, other: Tok[], c: Case): Outcome {
  const n = ws.length;
  const seq = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
  // The mistake: up to the word, then the next ones (or another word and then the next ones).
  let said: Tok[] = utter(ws, seq(0, k - 1), 500);
  let t = endOf(said, 500) + 100;
  if (c.mistake === 'another word') {
    const t0 = other[0].ms;
    said = said.concat(other.map((x) => ({ id: x.id, ms: t + (x.ms - t0) })));
    t = endOf(said, t) + 100;
  }
  said = said.concat(utter(ws, seq(k + 1, n - 1), t));
  let plannedEnd = endOf(said, t);

  const f = new Follower(ws);
  let live: LiveState = startLive(n);
  const tries = new Map<number, number>();
  let speakingUntil = -1;
  let voices = 0;
  let attempts = 0;
  let passedAt = 0;
  let wasPassed = false;
  const answer = (from: number) => {
    const ks = c.answer === 'word' ? [k] : c.answer === 'prev' ? seq(Math.max(0, k - 1), n - 1) : c.answer === 'prev2' ? seq(Math.max(0, k - 2), n - 1)
      : c.answer === 'next' ? seq(Math.min(n - 1, k + 1), n - 1) : seq(ws.findIndex((w) => w.ayah === ws[k].ayah), n - 1);
    attempts++;
    const u = utter(ws, ks, from, c.lose);
    said = said.filter((x) => x.ms < from).concat(u);
    plannedEnd = endOf(u, from);
  };
  for (let T = CHUNK; T < 240_000; T += CHUNK) {
    // The app's voice has ended: what was heard until now is set aside.
    if (speakingUntil >= 0 && T >= speakingUntil) {
      live = blame(live, [], T + REACT, MODE);
      speakingUntil = -1;
    }
    const heard = said.filter((x) => x.ms <= T).sort((p, q) => p.ms - q.ms);
    if (speakingUntil < 0) {
      const hm = heard.map((x) => x.ms);
      const r = step(live, f.feed(heard.map((x) => x.id), OLD ? undefined : { ms: hm, floor: live.floor, next: live.next }), hm, MODE, T + REACT);
      live = r.state;
      const passed = !['hidden', 'slip'].includes(live.words[k]);
      if (passed && !wasPassed) { wasPassed = true; passedAt = attempts; }
      const felt = T + LATE;
      if (r.tried !== null) {
        const m = (tries.get(r.tried) ?? 0) + 1;
        tries.set(r.tried, m);
        if (m >= TRIES || live.words[r.tried] === 'missed') {
          // The app says the word: the microphone hears it, and the student answers when it has ended (or over its end).
          voices++;
          live = blame(live, [r.tried], T + REACT, MODE);
          tries.set(r.tried, TRIES - 1);
          const v = utter(ws, [r.tried], felt + 400);
          const vEnd = endOf(v, felt + 400);
          said = said.filter((x) => x.ms < felt + 300).concat(v);
          speakingUntil = vEnd + 250;
          if (attempts < 8) {
            const from = c.overlap ? vEnd - 250 : vEnd + 450;
            const mine = r.tried === k ? null : r.tried;
            if (mine === null) answer(from);
            else { const u = utter(ws, seq(mine, n - 1), from, c.lose); said = said.concat(u); plannedEnd = endOf(u, from); }
            // What he says is heard with the app's voice, in order of time.
            said.sort((p, q) => p.ms - q.ms);
          }
        } else if (r.buzz !== null && attempts < 8) {
          // He feels the vibration, stops, thinks, and answers.
          const stop = felt + STOPS_IN;
          said = said.filter((x) => x.ms < stop);
          if (r.buzz === k || live.stuck === k) answer(stop + THINKS);
          else { const u = utter(ws, seq(r.buzz, n - 1), stop + THINKS, c.lose); said = said.concat(u); plannedEnd = endOf(u, stop + THINKS); }
        }
      }
      // He said the word alone and saw it appear: he reads on.
      if (c.answer === 'word' && passed && T > plannedEnd + 600 && live.next < n && live.stuck === null && said.every((x) => x.ms <= T)) {
        const u = utter(ws, seq(live.next, n - 1), T + 300);
        said = said.concat(u);
        plannedEnd = endOf(u, T + 300);
      }
    }
    if (T > plannedEnd + 6000 && speakingUntil < 0) break;
  }
  return { passedAt: wasPassed ? passedAt : 0, voices, finished: live.words.every((w) => w !== 'hidden' && w !== 'slip') };
}

const maybe = DATA && fs.existsSync(DATA) ? test : test.skip;
maybe('students answering a stop, on real recitation', () => {
  const files = fs.readdirSync(DATA).filter((x) => /^[a-z]+_\d{6}\.json$/.test(x)).sort();
  const by = new Map<string, Res>();
  for (const x of files) { const r = JSON.parse(fs.readFileSync(path.join(DATA, x), 'utf8')) as Res; by.set(`${r.reciter}_${r.surah}_${r.ayah}`, r); }
  const passages: { name: string; ws: Word[] }[] = [];
  for (const r of by.values()) {
    const nxt = by.get(`${r.reciter}_${r.surah}_${r.ayah + 1}`);
    const a = wordsOf(r);
    const b = nxt ? wordsOf(nxt) : null;
    if (!a || !b) continue;
    const ws = [...a, ...b];
    if (ws.length >= 6 && ws.length <= 45) passages.push({ name: `${r.reciter} ${r.surah}:${r.ayah}-${r.ayah + 1}`, ws });
  }
  const answers: Answer[] = ['word', 'prev', 'prev2', 'ayah', 'next'];
  const cases: Case[] = [];
  for (const mistake of ['left out', 'another word'] as const)
    for (const answer of answers)
      for (const lose of FULL ? [false, true] : [false])
        for (const overlap of FULL ? [false, true] : [false]) cases.push({ mistake, answer, lose, overlap });
  const rows: Record<string, { n: number; first: number; second: number; third: number; later: number; never: number; voices: number; finished: number }> = {};
  let runs = 0;
  const step12 = Math.max(1, Math.floor(passages.length / MOST));
  passages.forEach((p, pi) => {
    if (pi % step12 || pi / step12 >= MOST) return;
    const n = p.ws.length;
    const other = passages[(pi + 7) % passages.length].ws.find((w) => w.toks.length >= 4)!.toks;
    for (const k of (FULL ? [...new Set([2, n >> 1, n - 3])] : [n >> 1]).filter((x) => x >= 1 && x < n - 1)) {
      for (const c of cases) {
        const o = run(p.ws, k, other, c);
        const key = `${c.mistake} | ${c.answer} | ${c.lose ? 'first sound lost' : 'heard whole'} | ${c.overlap ? 'over the app’s voice' : 'after it'}`;
        const r = (rows[key] ??= { n: 0, first: 0, second: 0, third: 0, later: 0, never: 0, voices: 0, finished: 0 });
        r.n++;
        runs++;
        if (o.passedAt === 1) r.first++;
        else if (o.passedAt === 2) r.second++;
        else if (o.passedAt === 3) r.third++;
        else if (o.passedAt > 3) r.later++;
        else r.never++;
        r.voices += o.voices;
        if (o.finished) r.finished++;
      }
    }
  });
  const pc = (a: number, b: number) => `${Math.round((100 * a) / b)}%`;
  const lines = [`passages ${passages.length}, runs ${runs}`, 'mistake | answer | hearing | timing | n | 1st | 2nd | 3rd | later | never | voices/run | finished'];
  for (const [key, r] of Object.entries(rows)) lines.push(`${key} | ${r.n} | ${pc(r.first, r.n)} | ${pc(r.second, r.n)} | ${pc(r.third, r.n)} | ${pc(r.later, r.n)} | ${pc(r.never, r.n)} | ${(r.voices / r.n).toFixed(2)} | ${pc(r.finished, r.n)}`);
  if (OUT) fs.writeFileSync(OUT, lines.join('\n'));
  expect(passages.length).toBeGreaterThan(20);
}, 600_000);
