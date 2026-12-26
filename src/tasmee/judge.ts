/**
 * The two methods together (owner 2026-12-23: «سنستفيد من ميزات كل واحدة»):
 *
 *  - follow() — while reciting and after: where the student is, which word was said, skipped
 *    or replaced (red). It handles repetitions and jumps. Its own letter-level guess ('slip')
 *    is NOT shown: it comes from the model's single best guess and gave most false flags.
 *  - Quran Lab's documented readout — after the take ends, on the ayat as recited: consonants
 *    and vowels (orange, «يُرجَّح»), madd length and qalqalah (blue, tajweed).
 *
 * The readout assumes one stretch of speech said once. An ayah where the student repeated
 * something (follow's `extraAt` between two of its words) is cut there, and each piece is judged
 * on its own; the repeated speech itself is left out.
 *
 * Wasl or waqf: follow picks each word's form by what was heard, so a wrong last vowel can be
 * "explained" as a stop (ريبُ heard → the waqf form ريبْ, nothing to compare). When the next
 * sound comes right after the word the student did not stop, and the word is judged in a wasl
 * form whatever follow picked.
 */
import type { Edit, FollowResult, WordMark } from './follow';
import type { QlJudgement, QlSegment, QlSite } from '../../modules/quranlab-tasmee';

export type JudgeWord = {
  forms: number[][];
  ayah: number;
  /** Madd entries of the canonical form (forms[0]): unit index, class, accepted counts. */
  madd: { unit: number; maddClass: string; accepted: number[] }[];
  /** Per form: is it said joined to the next word (end = WASL)? Missing = no wasl check. */
  wasl?: boolean[];
};

/**
 * The next sound within this time after a word = the word was joined to it (no stop). In the
 * sheikhs' recordings a gap of 300 ms or more after a consonant is a real pause (≈1 % of gaps).
 */
export const JOIN_GAP_MS = 300;

/**
 * A word that starts the take or comes after this much silence. In the owner's voice tests
 * the first sound after silence was often not heard at all (بسم → «ـسم», الم → «لم», إياك →
 * «ياك» after a pause, 4 of 9 starts), so a missing first letter/vowel there is not flagged.
 */
export const ONSET_GAP_MS = 500;
/** How many leading units of such a word may be missing without a flag (letter + its vowel). */
const ONSET_UNITS = 2;

/** The model's vocabulary: consonants, «ں», then the vowels from here on. */
const FIRST_VOWEL = 31;

/** Token «ں» (ikhfa nasal) in the model's fixed vocabulary. */
const IKHFA_NASAL = 30;

/**
 * Orange = Quran Lab's documented per-site decision (a validated class passing its calibrated
 * threshold — the `flag` the module returns), plus two guards of ours, both measured on the six
 * sheikhs' correct recitation (3524 words) and the owner's deliberate mistakes (2026-12-24):
 *
 *  - the fused evidence must also reach ORANGE_FLOOR. Some class thresholds sit near zero
 *    (vowel_sub), and every flag under this floor was a false one;
 *  - a dropped consonant counts only when the heard text lacks that letter too. Most false
 *    flags were "first letter of the word missing" while the letter was plainly heard.
 *
 * With both: 5 false flags in 3524 words (0.14 %), 12 of 14 deliberate mistakes found. The
 * word-level threshold used before found 6 of 14 at the same false rate.
 */
export const ORANGE_FLOOR = 2;

/**
 * A letter heard as another letter needs more evidence. On the owner's voice (39 takes) this
 * class gave three false flags between 2.87 and 3.07 (ء→ت, ت→ط, ش→س) and found two real
 * mistakes (سدور 3.45, الوثواس 2.88); the model often hears a close letter either way. With
 * this floor: one false flag left on his voice instead of four, 18 of 25 mistakes found
 * instead of 19 (owner's decision 2026-12-24).
 */
export const LETTER_SWAP_FLOOR = 3.3;

/**
 * The two hearings must agree: the sounds heard while he recited are nearer to the word WITH the
 * mistake than to the word itself. The readout alone told testers of mistakes in words that had
 * been heard whole («ٱليتامى», «يحكم», «هم»: takes of 2026-12-25).
 */
function heardToo(form: readonly number[], heard: readonly number[], f: Flagged, i: number): boolean {
  // The vowel that ends a word is often heard as it should be, not as it was said: there the readout is
  // believed alone. Five of the owner's known mistakes («أنعمتُ», «ريبُ») are found only so.
  // A long one is heard for what it is: «كَانُواْ» and «قَالُوٓاْ», heard whole, were told as «كَانَ», «قَالَ» (students' reports, 2026-12-26).
  if (i === form.length - 1 && form[i] >= FIRST_VOWEL && form[i] < FIRST_VOWEL + 3) return true;
  const said = form.slice();
  if (f.kind === 'sub') said[i] = f.got;
  else if (f.kind === 'del') said.splice(i, 1);
  else said.splice(i, 0, f.got);
  return distance(heard, said) < distance(heard, form);
}

/**
 * A note on how the word was joined, not on how it was said. The live hearing took the word as stopped
 * on («ٱلۡقَلَٰٓئِدْ») and the readout judges it joined to the next («ٱلۡقَلَٰٓئِدَ»). When the next sound came at once,
 * in the model's next frame, there was no room for the vowel the note is about: fast reading, not a mistake. With
 * room for it the note stays: all seven known mistakes of this kind had 80 ms or more («أنعمتُ», «ريبُ»).
 * The same at the start: the hamza of «ٱلۡبَيۡتَ», which is not said when joined. From the owner's fast
 * al-Maidah 5:2 (2026-12-25).
 */
const FRAME_MS = 40;
function joining(w: JudgeWord, judged: number, live: number, i: number, nextMs: number): boolean {
  const form = w.forms[judged];
  const other = w.forms[live];
  if (other && live !== judged && nextMs <= FRAME_MS) {
    let same = 0;
    while (same < form.length && form[same] === other[same]) same++;
    if (i >= same) return true;
  }
  return i < 2 && w.forms.some((f) => f.length < form.length && f.every((u, n) => u === form[n + 2]));
}

/**
 * How long a long vowel must be heard on and on, live, for «you drew it too long» to be said. The
 * readout's length also takes in a pause after the vowel, and now and then is simply wrong: «الحرامَ»
 * read with 200 ms to its next letter was given 6 counts (a tester, 2026-12-25). Measured: vowels
 * really drawn were heard for 400–1400 ms, all others for 80 at most.
 */
const DRAWN_MS = 200;
/** How long unit i of the word's form was heard, in ms: of several of the same vowel its own, or the longest when one was not heard. */
function heldMs(form: readonly number[], i: number, heard: readonly number[], times: readonly HeardTime[], [from, to]: readonly [number, number]): number {
  const same: number[] = [];
  for (let t = Math.max(0, from); t <= to; t++) if (heard[t] === form[i] && times[t]) same.push(times[t].lastMs - times[t].firstMs);
  const before = form.slice(0, i).filter((u) => u === form[i]).length;
  return same.length === form.filter((u) => u === form[i]).length ? same[before] : Math.max(0, ...same);
}

/**
 * A word stopped on may draw its last long vowel 2, 4 or 6 counts, and the readout does not measure it
 * there. Beyond six is still too long: «ٱلۡكِتَٰبْ» drawn 4.6 and 6 s (the owner, 2026-12-25) was 58 and 60 of
 * his short vowels; six reciters reached 29 at most, and 4 s.
 */
const OVER_SHORTS = 36;
const OVER_MS = 3000;
function overdrawn(words: readonly JudgeWord[], r: FollowResult, heard: readonly number[], times: readonly HeardTime[]): number[] {
  const length = (i: number) => times[i + 1].firstMs - times[i].firstMs;
  const shorts: number[] = [];
  for (let i = 0; i + 1 < heard.length; i++) if (heard[i] >= FIRST_VOWEL && heard[i] < FIRST_VOWEL + 3 && length(i) < 600) shorts.push(length(i));
  if (shorts.length < 3) return [];
  const short = shorts.sort((a, b) => a - b)[shorts.length >> 1];
  return words.flatMap((w, k) => {
    const f = w.forms[r.form[k]];
    const last = r.span[k][1];
    if (!f || f.length < 2 || last < 1 || f[f.length - 1] >= FIRST_VOWEL || f[f.length - 2] < FIRST_VOWEL + 3) return [];
    if (heard[last] !== f[f.length - 1] || heard[last - 1] !== f[f.length - 2]) return [];
    const ms = length(last - 1);
    return ms >= OVER_MS && ms >= short * OVER_SHORTS ? [k] : [];
  });
}

function distance(a: readonly number[], b: readonly number[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** The form to judge word k in: follow's, unless the word was joined to what follows. */
function judgedForm(words: readonly JudgeWord[], r: FollowResult, times: readonly HeardTime[], k: number): number {
  const w = words[k];
  const chosen = r.form[k];
  if (!w.wasl || w.wasl[chosen]) return chosen;
  if (words[k + 1]?.ayah !== w.ayah) return chosen; // the ayah's end: stopping there is the norm
  const last = r.span[k][1];
  const next = times[last + 1];
  if (!next || next.firstMs - times[last].lastMs >= JOIN_GAP_MS) return chosen; // a real stop
  let best = chosen;
  let bestD = Infinity;
  w.forms.forEach((f, i) => {
    if (!w.wasl![i]) return;
    const d = distance(f, w.forms[chosen]);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/** Heard units with their time in the take (same indices as follow's `heard`). */
export type HeardTime = { firstMs: number; lastMs: number };

export type SegmentPlan = {
  segments: QlSegment[];
  /** Per segment, per path unit: [word index, unit index in its form]. */
  at: [number, number][][];
  /** Ayat with a repetition inside: judged in pieces, the repeated speech left out. */
  repeated: number[];
  /** Per word: the form it was judged in (-1 = not judged by the readout). */
  form: number[];
  /** Per word: said at the start of the take or after a silence (see ONSET_GAP_MS). */
  onset: boolean[];
  /** Per word: a sound of something else, then a silence, then the word without its first letter. */
  stray?: boolean[];
  /** Per word: its leading units left out of the path, not heard after a silence. */
  drop?: number[];
};

export function planSegments(words: readonly JudgeWord[], r: FollowResult, times: readonly HeardTime[]): SegmentPlan {
  const plan: SegmentPlan = { segments: [], at: [], repeated: [], form: words.map(() => -1), onset: words.map(() => false), drop: words.map(() => 0), stray: words.map(() => false) };
  const byAyah = new Map<number, number[]>();
  const isSaid = (k: number) => r.form[k] >= 0 && r.span[k][0] >= 0 && (r.marks[k] === 'ok' || r.marks[k] === 'slip' || r.marks[k] === 'wrong');
  // The first word said in the take starts after silence even when a stray sound precedes it.
  let firstSaid = Infinity;
  words.forEach((_, k) => {
    if (isSaid(k)) firstSaid = Math.min(firstSaid, r.span[k][0]);
  });
  words.forEach((w, k) => {
    if (!isSaid(k)) return;
    const s = r.span[k][0];
    plan.onset[k] = s === firstSaid || (times[s] !== undefined && times[s - 1] !== undefined && times[s].firstMs - times[s - 1].lastMs >= ONSET_GAP_MS);
    plan.stray![k] = times[s + 1] !== undefined && s < r.span[k][1] && times[s + 1].firstMs - times[s].lastMs >= ONSET_GAP_MS && r.edits[k].some((e) => e.kind === 'sub' && e.at === 0);
    const list = byAyah.get(w.ayah) ?? [];
    list.push(k);
    byAyah.set(w.ayah, list);
  });
  for (const [ayah, ks] of byAyah) {
    // Cut the ayah where extra speech (a repetition) lies between two of its words, or where the
    // student went back (the next word's last reading is not after this one's).
    const runs: number[][] = [[]];
    ks.forEach((k, n) => {
      if (n > 0) {
        const a = r.span[ks[n - 1]][1];
        const b = r.span[k][0];
        if (b <= a || r.extraAt.some((i) => i > a && i < b)) runs.push([]);
      }
      runs[runs.length - 1].push(k);
    });
    if (runs.length > 1) plan.repeated.push(ayah);
    for (const run of runs) {
      const units: number[] = [];
      const at: [number, number][] = [];
      const madd: QlSegment['madd'] = [];
      for (const k of run) {
        const fi = judgedForm(words, r, times, k);
        plan.form[k] = fi;
        const f = words[k].forms[fi];
        // After silence, leading units follow did not hear are not in the audio slice either:
        // leave them out of the path (judging them would only find them missing).
        let drop = 0;
        if (plan.onset[k] && fi === r.form[k]) {
          while (drop < ONSET_UNITS && r.edits[k].some((e) => e.kind === 'del' && e.at === drop)) drop++;
        }
        plan.drop![k] = drop;
        if (fi === 0) {
          for (const m of words[k].madd) {
            if (m.unit < f.length && m.unit >= drop) madd.push({ pos: units.length + m.unit - drop, cls: m.maddClass, accepted: m.accepted });
          }
        }
        f.forEach((u, i) => {
          if (i < drop) return;
          units.push(u);
          at.push([k, i]);
        });
      }
      const first = r.span[run[0]][0];
      const last = r.span[run[run.length - 1]][1];
      plan.segments.push({ units, startMs: times[first].firstMs, endMs: times[last].lastMs, madd });
      plan.at.push(at);
    }
  }
  return plan;
}

export type TajweedNote =
  | { kind: 'madd'; cls: string; count: number; accepted: number[]; /** Drawn beyond the longest madd there is. */ over?: boolean }
  | { kind: 'qalqalah'; letter: number; experimental: boolean };

export type FinalMark = WordMark | 'tajweed';

export type Verdict = {
  marks: FinalMark[];
  /** Per word: the reason for orange (from the readout) or red (from follow). */
  edits: Edit[][];
  tajweed: TajweedNote[][];
};

/**
 * Madd classes held back as experimental. None now: muttasil was (Quran Lab: ≈10 % false flags on
 * correct recitation), but a shortened muttasil then went unsaid, and testers took the madd check
 * for broken. On our reciters it flagged 3 of 148 correct sites; it is shown as likely, like the
 * rest (owner 2026-12-25), and the testers' reports tell how often it speaks.
 */
export const EXPERIMENTAL_MADD = new Set<string>();

type Flagged = { kind: 'sub' | 'del' | 'ins'; exp: number; got: number };

function siteEdit(s: Flagged, at: number): Edit {
  if (s.kind === 'sub') return { kind: 'sub', exp: s.exp, got: s.got, at };
  if (s.kind === 'del') return { kind: 'del', exp: s.exp, at };
  return { kind: 'ins', got: s.got, at };
}

export function mergeVerdict(words: readonly JudgeWord[], r: FollowResult, plan: SegmentPlan, j: QlJudgement, opts: { experimental: boolean; /** Every sound of the take, as follow() was given it: a note then needs both hearings (see heardToo). */ heard?: readonly number[]; /** When each of them was heard: a natural madd is then called too long only if it was (see DRAWN_MS). */ times?: readonly HeardTime[]; /** More evidence asked of an orange note than the floors below (the dashboard's leniency). */ more?: number }): Verdict {
  const marks: FinalMark[] = r.marks.map((m) => (m === 'slip' ? 'ok' : m));
  const edits: Edit[][] = r.edits.map((e, k) => (r.marks[k] === 'wrong' ? e : []));
  const lostOnset = (k: number, e: { kind: string; at: number }) => plan.onset[k] && e.kind === 'del' && e.at < ONSET_UNITS;
  marks.forEach((m, k) => {
    // Red only because the first sound after silence was not heard: not a memorization mistake.
    if (m === 'wrong' && edits[k].length && edits[k].every((e) => lostOnset(k, e))) {
      marks[k] = 'ok';
      edits[k] = [];
    }
  });
  const tajweed: TajweedNote[][] = words.map(() => []);
  j.segments.forEach((seg, si) => {
    const at = plan.at[si];
    // Per word, the flagged site that passes its threshold by the widest margin (see ORANGE_FLOOR).
    const best = new Map<number, { f: Flagged; i: number; margin: number }>();
    // At the start of speech the readout sometimes loses the word's first sounds in a row, not only the first two
    // («الٓمٓ», the owner's take of 2026-12-25): none of them is a mistake.
    const lost = new Map<number, number>();
    const lostOf = (w: number) => lost.get(w) ?? plan.drop?.[w] ?? 0;
    for (const s of seg.sites) {
      const [w, i] = at[s.pos];
      if (plan.onset[w] && s.flag?.kind === 'del' && i === lostOf(w)) lost.set(w, i + 1);
    }
    for (const s of seg.sites) {
      const f = s.flag;
      if (!f || f.fused < (f.cls === 'cons_sub' ? LETTER_SWAP_FLOOR : ORANGE_FLOOR) + (opts.more ?? 0)) continue;
      const [w, i] = at[s.pos];
      if (lostOnset(w, { kind: f.kind, at: i }) || (f.kind === 'del' && i < lostOf(w))) continue;
      // «نْ … ـَلَمْ»: the end of the word before, taken for the hamza of «أَلَمۡ» that was not heard after the silence.
      if (plan.stray?.[w] && i === 0) continue;
      // The ikhfa nasal is ghunna/ikhfa, which Quran Lab has no readout for: never flagged.
      if (s.exp === IKHFA_NASAL || f.got === IKHFA_NASAL) continue;
      if (f.cls === 'cons_del' && !r.edits[w].some((e) => e.kind === 'del' && e.at === i && e.exp === s.exp)) continue;
      const [from, to] = r.span[w];
      const nextMs = opts.times?.[to] && opts.times[to + 1] ? opts.times[to + 1].firstMs - opts.times[to].firstMs : Infinity;
      if (opts.heard && joining(words[w], plan.form[w], r.form[w], i, nextMs)) continue;
      if (opts.heard && !heardToo(words[w].forms[plan.form[w]], opts.heard.slice(from, to + 1), { kind: f.kind, exp: s.exp, got: f.got }, i)) continue;
      const b = best.get(w);
      if (!b || f.margin > b.margin) best.set(w, { f: { kind: f.kind, exp: s.exp, got: f.got }, i, margin: f.margin });
    }
    for (const [w, { f, i }] of best) {
      if (marks[w] !== 'ok') continue; // red stays red
      marks[w] = 'slip';
      edits[w] = [siteEdit(f, i)];
    }
    for (const m of seg.tajweed.madd ?? []) {
      if (!m.flagged) continue;
      const experimental = EXPERIMENTAL_MADD.has(m.cls);
      if (experimental && !opts.experimental) continue;
      const [w, unit] = at[m.pos];
      if (m.cls === 'FIXED2' && opts.heard && opts.times && heldMs(words[w].forms[plan.form[w]], unit, opts.heard, opts.times, r.span[w]) < DRAWN_MS) continue;
      const entry = plan.segments[si].madd.find((x) => x.pos === m.pos);
      tajweed[w].push({ kind: 'madd', cls: m.cls, count: m.count, accepted: entry?.accepted ?? [] });
    }
    const qalOn = seg.tajweed.qalqalahStatus === 'validated' || opts.experimental;
    if (qalOn) {
      for (const q of seg.tajweed.qalqalah ?? []) {
        if (!q.flagged) continue;
        const w = at[q.pos][0];
        tajweed[w].push({ kind: 'qalqalah', letter: plan.segments[si].units[q.pos], experimental: seg.tajweed.qalqalahStatus !== 'validated' });
      }
    }
  });
  if (opts.heard && opts.times)
    for (const k of overdrawn(words, r, opts.heard, opts.times))
      if (!tajweed[k].some((t) => t.kind === 'madd')) tajweed[k].push({ kind: 'madd', cls: 'FREE', count: 8, accepted: [2, 4, 6], over: true });
  tajweed.forEach((t, w) => {
    if (t.length && marks[w] === 'ok') marks[w] = 'tajweed';
  });
  return { marks, edits, tajweed };
}
