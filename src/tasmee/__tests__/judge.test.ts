import { explainTajweed } from '../explain';
import type { FollowResult } from '../follow';
import { mergeVerdict, planSegments, type JudgeWord } from '../judge';

// Two ayat of two words each; units are plain ids.
const words: JudgeWord[] = [
  { forms: [[2, 31, 3]], ayah: 1, madd: [] },
  { forms: [[4, 34]], ayah: 1, madd: [{ unit: 1, maddClass: 'FIXED2', accepted: [2] }] },
  { forms: [[5, 32]], ayah: 2, madd: [] },
  { forms: [[6, 36, 7]], ayah: 2, madd: [{ unit: 1, maddClass: 'MUTTASIL', accepted: [4, 5, 6] }] },
];
const times = Array.from({ length: 12 }, (_, i) => ({ firstMs: i * 100, lastMs: i * 100 + 80 }));

const base = (over: Partial<FollowResult> = {}): FollowResult => ({
  current: 4,
  marks: ['ok', 'ok', 'ok', 'ok'],
  solid: [true, true, true, true],
  diffs: [[3, 0], [2, 0], [2, 0], [3, 0]],
  form: [0, 0, 0, 0],
  extra: 0,
  edits: [[], [], [], []],
  span: [[0, 2], [3, 4], [5, 6], [7, 9]],
  extraAt: [],
  ...over,
});

const name = (id: number) => (['', '', 'ء', 'ب', 'ت', 'ث', 'ج', 'ح'][id] ?? { 31: 'a', 32: 'i', 34: 'aa', 36: 'uu' }[id] ?? '?');

describe('judge: the two methods together', () => {
  it('one segment per ayah, with the madd sites placed on the path', () => {
    const p = planSegments(words, base(), times);
    expect(p.segments).toHaveLength(2);
    expect(p.segments[0].units).toEqual([2, 31, 3, 4, 34]);
    expect(p.segments[0].madd).toEqual([{ pos: 4, cls: 'FIXED2', accepted: [2] }]);
    expect(p.segments[0].startMs).toBe(0);
    expect(p.segments[0].endMs).toBe(480);
  });

  it('an ayah with a repetition inside is judged in pieces, without the repeated speech', () => {
    const p = planSegments(words, base({ extraAt: [6], span: [[0, 2], [3, 4], [5, 5], [7, 9]] }), times);
    expect(p.repeated).toEqual([2]);
    expect(p.segments).toHaveLength(3);
    expect(p.segments[1].units).toEqual([5, 32]);
    expect(p.segments[2].units).toEqual([6, 36, 7]);
    expect(p.segments[2].startMs).toBe(700);
  });

  // Word 0 has a wasl form [2,31,3,31] and a waqf form [2,31,3]; follow picked the waqf one.
  const ww: JudgeWord[] = [
    { forms: [[2, 31, 3, 31], [2, 31, 3]], wasl: [true, false], ayah: 1, madd: [] },
    { forms: [[4, 34]], wasl: [true], ayah: 1, madd: [] },
  ];
  const r2 = (gapMs: number): [FollowResult, { firstMs: number; lastMs: number }[]] => [
    base({ marks: ['ok', 'ok'], form: [1, 0], span: [[0, 3], [4, 5]], diffs: [[3, 1], [2, 0]], edits: [[], []] }),
    [0, 100, 200, 300, 300 + gapMs + 80, 500 + gapMs].map((t) => ({ firstMs: t, lastMs: t + 80 })),
  ];

  it('a word joined to the next is judged in its wasl form (ريبُ هدى is not a stop on ريبْ)', () => {
    const [r, t] = r2(100);
    const p = planSegments(ww, r, t);
    expect(p.form[0]).toBe(0);
    expect(p.segments[0].units).toEqual([2, 31, 3, 31, 4, 34]);
  });

  it('a first sound lost after silence is not red, and is left out of the judged path', () => {
    const r = base({
      marks: ['wrong', 'ok', 'ok', 'ok'],
      edits: [[{ kind: 'del', exp: 2, at: 0 }], [], [], []],
      span: [[0, 1], [2, 3], [4, 5], [6, 8]],
    });
    const p = planSegments(words, r, times);
    expect(p.onset[0]).toBe(true);
    expect(p.segments[0].units).toEqual([31, 3, 4, 34]);
    const v = mergeVerdict(words, r, p, { wordTaus: { strict: 7 }, segments: [{ sites: [], tajweed: {} }, { sites: [], tajweed: {} }] }, { experimental: false });
    expect(v.marks[0]).toBe('ok');
  });

  it('a missing ikhfa nasal is never orange (no readout for ghunna/ikhfa)', () => {
    const r = base();
    const p = planSegments(words, r, times);
    const v = mergeVerdict(
      words,
      r,
      p,
      {
        wordTaus: { strict: 7 },
        segments: [{ sites: [{ pos: 3, cls: 'cons_del', exp: 30, got: -1, kind: 'del', fused: 12, site: true, flag: { cls: 'cons_del', got: -1, kind: 'del', fused: 12, margin: 9 } }], tajweed: {} }, { sites: [], tajweed: {} }],
      },
      { experimental: false },
    );
    expect(v.marks[1]).toBe('ok');
  });

  it('after a real pause the stop form follow picked is kept', () => {
    const [r, t] = r2(600);
    expect(planSegments(ww, r, t).form[0]).toBe(1);
  });

  it('follow’s own letter guess is not shown; the readout decides orange; red stays red', () => {
    const r = base({ marks: ['slip', 'ok', 'wrong', 'ok'] });
    const p = planSegments(words, r, times);
    const v = mergeVerdict(
      words,
      r,
      p,
      {
        wordTaus: { strict: 7 },
        segments: [
          { sites: [{ pos: 3, cls: 'cons_sub', exp: 4, got: 5, kind: 'sub', fused: 9, site: true, flag: { cls: 'cons_sub', got: 5, kind: 'sub', fused: 9, margin: 7 } }], tajweed: {} },
          { sites: [{ pos: 0, cls: 'cons_sub', exp: 5, got: 6, kind: 'sub', fused: 12, site: true, flag: { cls: 'cons_sub', got: 6, kind: 'sub', fused: 12, margin: 10 } }], tajweed: {} },
        ],
      },
      { experimental: false },
    );
    expect(v.marks).toEqual(['ok', 'slip', 'wrong', 'ok']);
    expect(v.edits[1]).toEqual([{ kind: 'sub', exp: 4, got: 5, at: 0 }]);
  });

  it('a long madd and a shortened muttasil are tajweed notes, said as likely', () => {
    const r = base();
    const p = planSegments(words, r, times);
    const j = {
      wordTaus: { strict: 7 },
      segments: [
        { sites: [], tajweed: { madd: [{ pos: 4, cls: 'FIXED2', ratio: 12, count: 4, flagged: true }] } },
        { sites: [], tajweed: { madd: [{ pos: 3, cls: 'MUTTASIL', ratio: 2, count: 2, flagged: true }] } },
      ],
    };
    const off = mergeVerdict(words, r, p, j, { experimental: false });
    expect(off.marks).toEqual(['ok', 'tajweed', 'ok', 'tajweed']);
    const on = mergeVerdict(words, r, p, j, { experimental: true });
    expect(on.marks[3]).toBe('tajweed');
    expect(explainTajweed(off.tajweed[1][0], name)).toBe('يُرجَّح أنك أطلت المد الطبيعي: قرأته نحو ٤ حركات، ومقداره هنا حركتان.');
    expect(explainTajweed(on.tajweed[3][0], name)).toBe(
      'يُرجَّح أنك قصّرت المد المتصل: قرأته نحو حركتين، ومقداره هنا من ٤ إلى ٦ حركات.',
    );
  });
  const site = (pos: number, exp: number, cls: string, kind: 'sub' | 'del', got: number, fused: number, margin: number, flagged = true) => ({
    pos,
    cls,
    exp,
    got,
    kind,
    fused,
    site: flagged,
    flag: flagged ? { cls, got, kind, fused, margin } : null,
  });
  const judged = (r: FollowResult, sites: ReturnType<typeof site>[]) =>
    mergeVerdict(words, r, planSegments(words, r, times), { wordTaus: {}, segments: [{ sites, tajweed: {} }, { sites: [], tajweed: {} }] }, { experimental: false });

  it('orange needs a flagged site with enough evidence: a flag under the floor is not shown', () => {
    // «رحلةُ» (2.54) is found; a vowel flag at 0.8 passes its own threshold but is too weak.
    expect(judged(base(), [site(1, 31, 'vowel_sub', 'sub', 32, 2.54, 2.97)]).marks[0]).toBe('slip');
    expect(judged(base(), [site(1, 31, 'vowel_sub', 'sub', 32, 0.8, 1.23)]).marks[0]).toBe('ok');
    // A high score that passes no class threshold is not a flag at all.
    expect(judged(base(), [site(1, 31, 'vowel_sub', 'sub', 32, 9, 0, false)]).marks[0]).toBe('ok');
  });

  it('a letter heard as another letter needs more evidence than a vowel', () => {
    // «سدور» (3.45) is found; ش→س at 2.93 on a correct reading is not shown.
    expect(judged(base(), [site(0, 2, 'cons_sub', 'sub', 3, 3.45, 1.36)]).marks[0]).toBe('slip');
    expect(judged(base(), [site(0, 2, 'cons_sub', 'sub', 3, 2.93, 0.84)]).marks[0]).toBe('ok');
  });

  it('the word shows the site that passes its threshold by the widest margin', () => {
    const v = judged(base(), [site(0, 2, 'cons_sub', 'sub', 3, 4, 1.9), site(1, 31, 'vowel_sub', 'sub', 32, 3, 3.4)]);
    expect(v.edits[0]).toEqual([{ kind: 'sub', exp: 31, got: 32, at: 1 }]);
  });

  it('a dropped consonant is orange only when the heard text lacks that letter too', () => {
    const s = [site(3, 4, 'cons_del', 'del', -1, 3.8, 1.07)];
    expect(judged(base(), s).marks[1]).toBe('ok');
    const heardWithout = base({ marks: ['ok', 'slip', 'ok', 'ok'], edits: [[], [{ kind: 'del', exp: 4, at: 0 }], [], []] });
    expect(judged(heardWithout, s).marks[1]).toBe('slip');
  });

  // The testers' takes of 2026-12-25: a word read well was given a note the first hearing did not have.
  describe('with what was heard live: a note needs both hearings', () => {
    const both = (heard: number[], s: ReturnType<typeof site>) =>
      mergeVerdict(words, base(), planSegments(words, base(), times), { wordTaus: {}, segments: [{ sites: [s], tajweed: {} }, { sites: [], tajweed: {} }] }, { experimental: false, heard }).marks[0];
    const vowel = site(1, 31, 'vowel_sub', 'sub', 32, 9, 5);

    it('heard right the first time: no note', () => {
      expect(both([2, 31, 3, 4, 34, 5, 32, 6, 36, 7], vowel)).toBe('ok');
    });

    it('heard with the same mistake both times: the note stays', () => {
      expect(both([2, 32, 3, 4, 34, 5, 32, 6, 36, 7], vowel)).toBe('slip');
    });

    it('the short vowel that ends a word is believed from the second hearing alone; a long one is not', () => {
      const heard = [2, 31, 3, 4, 34, 5, 32, 6, 36, 7];
      const last = (first: ReturnType<typeof site>[], second: ReturnType<typeof site>[]) =>
        mergeVerdict(words, base(), planSegments(words, base(), times), { wordTaus: {}, segments: [{ sites: first, tajweed: {} }, { sites: second, tajweed: {} }] }, { experimental: false, heard }).marks;
      expect(last([], [site(1, 32, 'vowel_sub', 'sub', 31, 9, 5)])[2]).toBe('slip');
      expect(last([site(4, 34, 'vowel_sub', 'sub', 32, 9, 5)], [])[1]).toBe('ok');
    });
  });

  // «الحرام» (al-Maidah 5:2), Honor BRP-NX1, 2026-12-25: two counts read, «6 حركات» said.
  it('a natural madd is «too long» only when it was heard long', () => {
    const p = planSegments(words, base(), times);
    const j = { wordTaus: {}, segments: [{ sites: [], tajweed: { madd: [{ pos: 4, cls: 'FIXED2', ratio: 27.8, count: 6, flagged: true }] } }, { sites: [], tajweed: {} }] };
    const heard = [2, 31, 3, 4, 34, 5, 32, 6, 36, 7];
    const marks = (held: number) => mergeVerdict(words, base(), p, j, { experimental: false, heard, times: times.map((t, i) => (i === 4 ? { firstMs: t.firstMs, lastMs: t.firstMs + held } : t)) }).marks[1];
    expect(marks(40)).toBe('ok');
    expect(marks(1400)).toBe('tajweed');
  });

  // «ٱلۡكِتَٰبْ» (al-Baqarah 2:2) drawn 4.6 s and stopped on: no note was given (the owner, 2026-12-25).
  it('a stop drawn beyond six counts is a note; up to six is free', () => {
    const w1: JudgeWord[] = [{ forms: [[2, 31, 3, 32, 4, 31, 5, 33, 6, 34, 7]], ayah: 1, madd: [] }];
    const heard = w1[0].forms[0];
    const r = base({ marks: ['ok'], solid: [true], diffs: [[11, 0]], form: [0], edits: [[]], span: [[0, 10]], current: 1 });
    const run = (ms: number) => {
      const t = heard.map((_, i) => { const at = i * 80 + (i === 10 ? ms - 80 : 0); return { firstMs: at, lastMs: at }; });
      return mergeVerdict(w1, r, planSegments(w1, r, t), { wordTaus: {}, segments: [{ sites: [], tajweed: {} }] }, { experimental: false, heard, times: t });
    };
    expect(run(2200).marks[0]).toBe('ok');
    expect(run(4600).marks[0]).toBe('tajweed');
    expect(explainTajweed(run(4600).tajweed[0][0], name)).toContain('فوق ست حركات');
  });

  describe('how a word was joined (al-Maidah 5:2 read fast, 2026-12-25)', () => {
    // «ٱلۡقَلَٰٓئِدَ» heard live without its last vowel; the readout judges the joined form.
    const w2: JudgeWord[] = [
      { forms: [[2, 31, 3, 31], [2, 31, 3]], wasl: [true, false], ayah: 1, madd: [] },
      { forms: [[2, 31, 5, 32], [5, 32]], ayah: 1, madd: [] },
    ];
    const r = base({ marks: ['ok', 'ok'], solid: [true, true], diffs: [[3, 0], [4, 0]], form: [1, 0], edits: [[], []], span: [[0, 2], [3, 6]], current: 2 });
    const heard = [2, 31, 3, 2, 31, 5, 32];
    const run = (nextMs: number, s: ReturnType<typeof site>) => {
      const t = heard.map((_, i) => ({ firstMs: i < 3 ? i * 80 : 160 + nextMs + (i - 3) * 80, lastMs: i < 3 ? i * 80 : 160 + nextMs + (i - 3) * 80 }));
      return mergeVerdict(w2, r, planSegments(w2, r, t), { wordTaus: {}, segments: [{ sites: [s], tajweed: {} }] }, { experimental: false, heard, times: t }).marks;
    };
    const last = site(3, 31, 'vowel_sub', 'sub', 32, 5, 5);

    it('the next sound came at once: nothing is said of the vowel between', () => {
      expect(run(40, last)[0]).toBe('ok');
    });

    it('there was room for the vowel: the note stays («أنعمتُ»)', () => {
      expect(run(80, last)[0]).toBe('slip');
    });
  });

  it('sounds lost in a row at the start of speech are no mistake («الٓمٓ»)', () => {
    const s = [0, 1, 2].map((p) => site(p, words[0].forms[0][p], 'cons_del', 'del', -1, 9, 6));
    const r = base({ marks: ['slip', 'ok', 'ok', 'ok'], edits: [[{ kind: 'del', exp: 3, at: 2 }], [], [], []] });
    expect(judged(r, s).marks[0]).toBe('ok');
    expect(judged(r, s.slice(2)).marks[0]).toBe('slip');
  });

  it('the first word said starts after silence even when a stray sound precedes it', () => {
    const r = base({ marks: ['slip', 'ok', 'ok', 'ok'], edits: [[{ kind: 'del', exp: 2, at: 0 }], [], [], []], span: [[1, 2], [3, 4], [5, 6], [7, 9]] });
    const p = planSegments(words, r, times);
    expect(p.onset[0]).toBe(true);
    expect(p.segments[0].units).toEqual([31, 3, 4, 34]);
  });

  it('going back inside an ayah cuts it: each piece keeps its own stretch of audio', () => {
    // Word 0 was read again after word 1 (its last reading is later in the take).
    const r = base({ span: [[5, 7], [3, 4], [8, 9], [10, 11]], extraAt: [0, 1, 2] });
    const p = planSegments(words, r, times);
    expect(p.repeated).toEqual([1]);
    expect(p.segments.map((x) => [x.startMs, x.endMs])).toEqual([
      [500, 780],
      [300, 480],
      [800, 1180],
    ]);
  });
});
