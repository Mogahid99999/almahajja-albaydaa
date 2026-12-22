/**
 * Reference results from the approved prototype (concept-f.html), run in Chrome:
 * what its own engine answers, for src/hifz/engine/__tests__/golden.test.ts.
 *
 *   node scripts/hifz/build-golden.mjs [path to concept-f.html]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '../../vps/certs/node_modules/playwright-core/index.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = path.resolve(process.argv[2] ?? path.join(root, '..', 'hifz-design-concepts', 'concept-f.html'));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.goto(pathToFileURL(html).href);

// Its text search is not reachable from outside, so its own source is run on its own text.
const f = fs.readFileSync(path.join(path.dirname(html), 'src', 'f.js'), 'utf8');
const findSource = f.slice(f.indexOf('const bare = w =>'), f.indexOf('/* نتيجة: النص المعتمد حول الموضع'));

const out = await page.evaluate((findSource) => {
  const E = __t.RV;
  const t = E.T();
  // A fixed «today», so the file does not depend on when it is built.
  // It falls on the same weekday as the day of the run: both sides count weekdays.
  const DAY0 = 20800 + ((((t - 20800) % 7) + 7) % 7);
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (l) => l[int(0, l.length - 1)];
  const shift = (st, by) => {
    const s = JSON.parse(JSON.stringify(st));
    s.ranges.forEach((r) => (r.last += by));
    s.rd = (s.rd || []).map(([a, b, d]) => [a, b, d < 0 ? d - by : d + by]);
    s.cycles.forEach((c) => { c.start += by; if (c.hit) c.hit += by; if (c.end) c.end += by; });
    s.sched.forEach((x) => (x.d += by));
    if (s.ease) s.ease += by;
    if (s.newD) s.newD += by;
    if (s.pos0) s.pos0.d += by;
    return s;
  };
  const slim = (s) => ({
    ranges: s.ranges.map(({ a, b, st, str, last, rv }) => ({ a, b, st, str, last, rv })),
    rv: s.rv, rd: s.rd || [], ease: s.ease || 0, newD: s.newD || 0, pos0: s.pos0 || null,
    cycles: s.cycles.map((c) => ({ id: c.id, name: '', ranges: c.ranges, any: c.any, unit: c.unit, mode: c.mode, amt: c.amt, days: c.days, wd: c.wd, start: c.start, on: c.on, dup: c.dup, rep: c.rep, shares: c.shares, partial: !!c.n0, seen: c.seen, runs: c.runs || 0, hit: c.hit, end: c.end })),
    sched: s.sched.map(({ id, a, b, d, done }) => ({ id, a, b, d, done })),
  });
  const plan = (p) => [p.items.map((x) => [x.key, x.segs]), p.notes.map((n) => n.key)];
  const norm = (st) => { const s = shift(st, DAY0 - t); return s; };

  // 1. Portions over 90 days, from many starting states.
  const runs = [];
  const variants = {
    seed: () => {},
    sura: (s) => { s.rv.dir = 'sura'; },
    fwd: (s) => { s.rv.dir = 'fwd'; },
    light: (s) => { s.ease = DAY0 + 2; },
    days: (s) => { s.rv.near.by = 'days'; s.rv.near.k = 3; s.rv.wd = [0, 2, 4]; s.rv.nw.unit = 'ayat'; s.rv.nw.amt = 7; },
    grow: (s) => { s.rv.near.on = s.rv.far.on = true; s.rv.far.mode = 'grow'; s.rv.far.per = 5; s.rv.far.cap = 15; if (s.rv.pos == null) s.rv.pos = E.G(67, 30); },
  };
  for (const who of ['new', 'mid', 'scat', 'hafiz', 'back'])
    for (const [v, f] of Object.entries(variants)) {
      const s = norm(E.seed(who));
      f(s);
      const from = slim(JSON.parse(JSON.stringify(s)));
      runs.push({ name: `${who}/${v}`, from, days: E.project(s, DAY0, 90).map(plan) });
    }

  // 2. Random sets: shares, pools, amounts.
  const sets = [];
  for (let i = 0; i < 60; i++) {
    const ranges = Array.from({ length: int(1, 7) }, () => { const a = int(0, 6200); return [a, Math.min(6235, a + int(0, pick([6, 60, 600])))]; });
    const m = E.mask(ranges);
    const c = { unit: pick(['ayat', 'pages', 'hizb', 'juz']), mode: pick(['days', 'amount']), amt: int(1, 9), days: int(1, 40) };
    sets.push({ ranges, c, segs: E.segsOf(m), faces: E.faces(m), juz: E.juzCount(m), shares: E.split(m, c) });
  }

  // 3. Sessions recorded one after another, over the days, through saveS itself.
  const stories = [];
  for (let k = 0; k < 14; k++) {
    const who = pick(['new', 'mid', 'scat', 'back']);
    const s = E.seed(who);
    if (who !== 'mid' && rnd() < 0.7) Object.assign(s.rv, { pos: E.G(67, 30) }), (s.rv.nw.on = s.rv.near.on = true), (s.rv.far.on = rnd() < 0.5);
    s.rv.dir = pick(['juz', 'juz', 'sura', 'fwd']);
    s.off = 0;
    __t.RV.S = s;
    const from = slim(norm(s));
    const steps = [];
    for (let day = 0; day < 40; day += int(1, 3)) {
      s.off = day;
      __t.RV.S = s;
      const p = E.dayPlan(s, E.T());
      const before = plan(p);
      const acts = [];
      const todo = p.items.filter(() => rnd() < 0.7).flatMap((x) => x.segs.map(([a, b]) => ({ k: x.k === 'new' ? 'new' : 'review', a, b, src: x.key })));
      if (rnd() < 0.5) { const a = int(0, 6200); todo.push({ k: pick(['new', 'review', 'test']), a, b: Math.min(6235, a + int(0, 40)), src: '' }); }
      for (const x of todo) {
        const self = int(0, 3);
        const status = x.k === 'new' ? pick(['kept', 'kept', 'kept', 'learn']) : '';
        const cur = __t.S;
        const r = __t.RV.saveS({ ...x, self, status, id: 'x' });
        if (r.ask && r.p0 == null) __t.S.rv.pos = x.b; // what rec() does after saveS
        acts.push({ ...x, self, status });
        void cur;
      }
      steps.push({ day: DAY0 + day, plan: before, acts });
    }
    const end = slim(shift(__t.S, DAY0 - t));
    stories.push({ from, steps, end, after: plan(E.dayPlan(norm(__t.S), DAY0 + 41)) });
  }

  // 4. Comparison and challenges, over random events.
  const O = __t.SO;
  const metrics = [];
  for (let k = 0; k < 40; k++) {
    const rs = () => Array.from({ length: int(0, 2) }, () => { const a = int(0, 900); return [a, a + int(0, 60)]; });
    const log = Array.from({ length: int(5, 40) }, (_, i) => ({ id: String(i).padStart(3, '0'), d: DAY0 + int(0, 39), k: pick(['new', 'review', 'test']), nw: rs(), ks: rs(), pr: rnd() < 0.2 }));
    log.sort((x, y) => x.d - y.d || (x.id < y.id ? -1 : 1));
    const L = log.map(({ pr, ...x }) => (pr ? { ...x, pr: 1 } : x));
    const from = DAY0 + int(0, 25), to = from + 6, today = from + int(0, 12);
    const H = [{ d: 0, L: [0, 2, 4, 6] }, { d: from + 3, L: [1, 2, 3] }];
    const wdl = pick([null, [0, 1, 2], [0, 1, 2, 3, 4, 5, 6]]);
    const gone = rs();
    metrics.push({ log, from, to, today, H, gone, wd: wdl,
      nw: O.scNew(L, from, to, gone), rv: O.scRev(L, from, to), reg: O.scReg(L, from, to, H, today),
      ch: ['new5', 'rev5', 'reg7', 'ses5'].map((c) => [c, O.chNow({ log: L.map((x) => ({ ...x, ...(x.pr ? { pr: [[1, 1]] } : {}) })), gone }, { k: c, from, wd: wdl }, today), O.chMax({ k: c, from, wd: wdl })]) });
  }

  // 5. Similar ayat: the prototype's trial pairs, by number.
  const similar = O.MTS.map((m) => ({
    pair: m.L,
    diff: O.diffW(...m.L).map((x) => [...x]),
    ask: [0, 1].flatMap((k) => ['dif', 'cpl', 'sur'].filter((ty) => O.mqMake(m, ty, k)).map((ty) => `${ty}${k}`)),
    start: [0, 1].map((k) => O.mqMake(m, 'cpl', k)?.i ?? null),
    fits: Array.from({ length: 12 }, () => { const k = int(0, 1); const n = O.diffW(...m.L)[k].size; const sel = [...new Set(Array.from({ length: n }, () => int(0, 14)))].sort((a, b) => a - b); return { k, sel, ok: sel.length === n && O.mqFit(m.L[k], m.L[1 - k], sel) }; }),
  }));

  // 6. Search, for pieces of the text itself as a student types them, and by first letters.
  const find = new Function('Q', 'N', `${findSource}; return find;`)(__t.Q, 6236);
  const plain = (w) => w.replace(/[ۥۦ]/g, '').replace(/ٱ/g, 'ا').replace(/ٰ/g, 'ا').replace(/[^ء-ي]|ـ/g, '');
  const search = [];
  for (let i = 0; i < 60; i++) {
    const w = __t.Q[int(0, 6235)].split(' ').map(plain).filter(Boolean);
    const at = int(0, Math.max(0, w.length - 2));
    let q = w.slice(at, at + int(1, 3)).join(' ');
    if (i % 3 === 1) q = q.slice(0, Math.max(3, q.length - 2));
    if (i % 3 === 2) q = q.replace(/ا/g, (c, j) => (j ? '' : c));
    const L = find(q);
    search.push({ q, n: L.length, first: L.slice(0, 8) });
  }
  return { DAY0, runs, sets, stories, metrics, similar, search };
}, findSource);
await browser.close();

const file = path.join(root, 'src/hifz/engine/__tests__/golden.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(path.relative(root, file), Math.round(fs.statSync(file).size / 1024), 'KB;', out.runs.length, 'runs,', out.sets.length, 'sets,', out.stories.length, 'stories');
