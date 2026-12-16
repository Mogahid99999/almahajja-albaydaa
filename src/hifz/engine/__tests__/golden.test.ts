/** The engine against the approved prototype itself (scripts/hifz/build-golden.mjs). */
import { applyEvent, emptyState, running, sessionEvent, settled, type Folded } from '../fold';
import { cloneState, dayPlan, project, split, type Cycle, type DayPlan, type HifzState } from '../plan';
import { faces, juzCount, norm, type Segs } from '../segs';

type Plan = [[string, Segs][], string[]];
type From = Omit<HifzState, 'rd' | 'today'> & { rd: [number, number, number][] };
type Act = { k: 'new' | 'review' | 'test'; a: number; b: number; src: string; self: 0 | 1 | 2 | 3; status: '' | 'kept' | 'learn' };
const golden = jest.requireActual('./golden.json') as {
  DAY0: number;
  runs: { name: string; from: From; days: Plan[] }[];
  sets: { ranges: Segs; c: Pick<Cycle, 'unit' | 'mode' | 'amt' | 'days'>; segs: Segs; faces: number; juz: number; shares: Segs[] }[];
  stories: { from: From; steps: { day: number; plan: Plan; acts: Act[] }[]; end: From; after: Plan }[];
};

function load(f: From): Folded {
  const rd = emptyState().rd;
  for (const [a, b, d] of f.rd) rd.fill(d, a, b + 1);
  const s = structuredClone(f);
  return { ...emptyState(), ...s, rd };
}
const brief = (p: DayPlan): Plan => [p.items.map((x) => [x.key, x.segs]), p.notes.map((n) => n.key)];
/** [a, b, last review] wherever there is one, joined up. */
function rdOf(rd: Int32Array): [number, number, number][] {
  const out: [number, number, number][] = [];
  rd.forEach((d, g) => {
    const l = out[out.length - 1];
    if (!d) return;
    if (l && l[2] === d && l[1] === g - 1) l[1] = g;
    else out.push([g, g, d]);
  });
  return out;
}
const keptBy = (f: Pick<HifzState, 'ranges'>, st: string) => norm(f.ranges.filter((r) => r.st === st).map((r) => [r.a, r.b]));
/** Strength and last day per ayah: how the ranges are cut does not matter. */
function perAyah(f: Pick<HifzState, 'ranges'>): string[] {
  const out: string[] = [];
  for (const r of f.ranges) for (let g = r.a; g <= r.b; g++) out[g] = `${r.st} ${r.str.toFixed(3)} ${r.last}`;
  return out;
}

describe('same answers as the approved prototype', () => {
  it.each(golden.runs.map((r) => [r.name, r] as const))('90 days of portions: %s', (_n, r) => {
    const days = project(load(r.from), golden.DAY0, 90).map(brief);
    const i = days.findIndex((d, k) => JSON.stringify(d) !== JSON.stringify(r.days[k]));
    expect(i < 0 ? null : { day: i, got: days[i] }).toEqual(i < 0 ? null : { day: i, got: r.days[i] });
  });

  it('sets: ayat, pages, juz, and sharing out over days', () => {
    for (const x of golden.sets) {
      const s = norm(x.ranges);
      expect(s).toEqual(x.segs);
      expect(faces(s)).toBeCloseTo(x.faces, 3);
      expect(juzCount(s)).toBeCloseTo(x.juz, 3);
      expect({ c: x.c, shares: split(s, x.c) }).toEqual({ c: x.c, shares: x.shares });
    }
  });

  it.each(golden.stories.map((s, i) => [i, s] as const))('forty days of recorded sessions: %i', (_i, story) => {
    let st = load(story.from);
    for (const step of story.steps) {
      expect({ day: step.day, plan: brief(dayPlan(st, step.day)) }).toEqual({ day: step.day, plan: step.plan });
      for (const x of step.acts) {
        const e = sessionEvent(st, { id: 'x', day: step.day, kind: x.k, a: x.a, b: x.b, status: x.status || undefined });
        const now = running(st);
        applyEvent(now, { ...e, self: x.self, src: x.src });
        st = settled(now);
      }
    }
    expect(keptBy(st, 'kept')).toEqual(keptBy(story.end, 'kept'));
    expect(keptBy(st, 'learn')).toEqual(keptBy(story.end, 'learn'));
    expect(perAyah(st)).toEqual(perAyah(story.end));
    expect(rdOf(st.rd)).toEqual(rdOf(load(story.end).rd));
    expect({ pos: st.rv.pos, newD: st.newD }).toEqual({ pos: story.end.rv.pos, newD: story.end.newD });
    const c = (s: Pick<HifzState, 'cycles'>) => s.cycles.map(({ id, seen, shares, runs, hit, end }) => ({ id, seen: norm(seen), shares, runs, hit, end }));
    expect(c(st)).toEqual(c(story.end));
    expect(brief(dayPlan(st, golden.DAY0 + 41))).toEqual(story.after);
  });

  it('a projection leaves the state as it was', () => {
    const st = load(golden.runs[0].from);
    const was = cloneState(st);
    project(st, golden.DAY0, 10);
    expect(st).toEqual(was);
  });
});
