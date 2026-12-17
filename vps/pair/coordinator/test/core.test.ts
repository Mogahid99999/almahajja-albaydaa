import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Coordinator, type Deps, type State } from '../src/core.js';
import { mayOverlap } from '../src/gates.js';
import { Load, type Sample } from '../src/load.js';
import { K, mergeSettings, settings0 } from '../src/settings.js';
import { seal, unseal, type Receipt } from '../src/shared/pairSeal.js';
// @ts-expect-error a plain script
import { render, SOURCE, TARGET } from '../scripts/sync-shared.mjs';

const SECRET = 'x'.repeat(40);
const MIN = 60_000;
const fine: Sample = { cpu: 0.1, core: 0.2, steal: 0, memMb: 8000, drops: 0 };
const flush = () => new Promise((r) => setTimeout(r, 15)); // signing runs on another thread

/** A coordinator, its voice server and its phones, all in this file's own time. */
class World {
  now = Date.UTC(2026, 11, 18, 12);
  rooms = new Map<string, string[]>();
  opened: string[] = [];
  said = new Map<string, any[]>();
  called: string[] = [];
  saved: State | null = null;
  here = new Set<string>(); // phones with the screen open
  load: Sample | null = fine;
  live: boolean | null = false;
  broken = false;
  c: Coordinator;
  constructor(s?: Partial<State>, now?: number) {
    if (now) this.now = now;
    this.c = new Coordinator(this.deps(), s);
    this.c.lectures(false);
    this.c.sample(fine);
  }
  deps(): Deps {
    return {
      now: () => this.now, secret: SECRET, url: 'wss://pair',
      rooms: {
        open: async (id) => { if (this.broken) throw new Error('down'); this.rooms.set(id, []); this.opened.push(id); },
        close: async (id) => void this.rooms.delete(id),
        token: async (id, w) => `tok:${id}:${w}`,
        list: async () => this.rooms,
      },
      send: (u, m: any) => {
        this.said.set(u, [...(this.said.get(u) ?? []), m]);
        if (m.t === 'call' && this.here.has(u)) void this.c.says(u, { t: 'yes' });
        if (m.t === 'go' && this.here.has(u)) this.enter(m.id, u);
      },
      save: (s) => { this.saved = JSON.parse(JSON.stringify(s)); },
      call: (u) => void this.called.push(u),
      log: () => {},
    };
  }
  who = (id: string, u: string): 'a' | 'b' => (u.endsWith('a') ? 'a' : 'b');
  enter(id: string, u: string) { const r = this.rooms.get(id); if (r && !r.includes(this.who(id, u))) r.push(this.who(id, u)); }
  leave(id: string, u: string) { this.rooms.set(id, (this.rooms.get(id) ?? []).filter((x) => x !== this.who(id, u))); }
  ticket = (id: string, u: string, ttl = 120) => seal(SECRET, 'ticket', { id, a: `${id}a`, b: `${id}b`, u }, ttl, this.now);
  async come(id: string, ...w: ('a' | 'b')[]) {
    for (const x of w) { this.here.add(id + x); await this.c.hello(await this.ticket(id, id + x)); }
    await flush();
  }
  away(u: string) { this.here.delete(u); this.c.gone(u); }
  async pass(ms: number) {
    for (let t = 0; t < ms; t += 1000) {
      this.now += 1000;
      if (this.now % 5000 === 0) {
        this.c.sample(this.load);
        if (this.live !== null) this.c.lectures(this.live);
        this.c.rooms(this.rooms);
      }
      this.c.tick();
      if (t % 10_000 === 0 || this.c) await new Promise((r) => setImmediate(r));
    }
    await flush();
  }
  last = (u: string, t: string) => [...(this.said.get(u) ?? [])].reverse().find((m) => m.t === t);
  st = (u: string) => this.last(u, 'st');
  all = (u: string, t: string) => (this.said.get(u) ?? []).filter((m) => m.t === t);
}
let w: World;
beforeEach(() => { w = new World(); });

describe('البدء', () => {
  it('يبدأ الزوج حين يحضر الطرفان، ولا تُنشأ غرفة قبل ذلك', async () => {
    await w.come('p', 'a');
    await w.pass(30_000);
    expect(w.opened).toEqual([]);
    expect(w.st('pa')).toMatchObject({ st: 'wait', mate: false });
    await w.come('p', 'b');
    await w.pass(2000);
    expect(w.opened).toEqual(['p']);
    expect(w.last('pa', 'go')).toMatchObject({ token: 'tok:p:a', url: 'wss://pair' });
    expect(w.last('pb', 'go')).toMatchObject({ token: 'tok:p:b' });
  });
  it('زوج كل عشرين ثانية على الأكثر', async () => {
    for (const p of ['p', 'q', 'r']) await w.come(p, 'a', 'b');
    await w.pass(2000);
    expect(w.opened).toEqual(['p']);
    expect(w.st('ra')).toMatchObject({ st: 'queue', pos: 2, why: '' });
    await w.pass(15_000);
    expect(w.opened).toEqual(['p']);
    await w.pass(6000);
    expect(w.opened).toEqual(['p', 'q']);
  });
  it('لم يأتِ الآخر خلال خمس دقائق: ينتهي الطلب', async () => {
    await w.come('p', 'a');
    await w.pass(5 * MIN + 1000);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'late', receipt: '' });
  });
  it('اعتذر المدعو: يعلم الداعي فورًا', async () => {
    await w.come('p', 'a');
    w.c.decline('p');
    expect(w.last('pa', 'end')).toMatchObject({ why: 'declined' });
  });
  it('تعذر إنشاء الغرفة: يبقى الزوج في مكانه ثم يبدأ', async () => {
    w.broken = true;
    await w.come('p', 'a', 'b');
    await w.pass(3000);
    expect(w.st('pa')).toMatchObject({ st: 'queue', pos: 1 });
    w.broken = false;
    await w.pass(25_000);
    expect(w.opened).toEqual(['p']);
  });
});

describe('التذاكر', () => {
  it('المزورة والمنتهية ومن نوع آخر ومن ليس من الزوج مرفوضة', async () => {
    const t = await w.ticket('p', 'pa');
    const other = await seal('y'.repeat(40), 'ticket', { id: 'p', a: 'pa', b: 'pb', u: 'pa' }, 120, w.now);
    const kind = await seal(SECRET, 'receipt', { id: 'p', a: 'pa', b: 'pb', u: 'pa' }, 120, w.now);
    const third = await seal(SECRET, 'ticket', { id: 'p', a: 'pa', b: 'pb', u: 'zz' }, 120, w.now);
    const body = t.split('.')[0]!, changed = Buffer.from(Buffer.from(body, 'base64url').toString().replace('"u":"pa"', '"u":"pb"')).toString('base64url') + '.' + t.split('.')[1];
    for (const x of [other, kind, third, changed, '', null, 'a.b.c', t + '.x']) expect(await w.c.hello(x)).toBeNull();
    expect(await w.c.hello(t)).toBe('pa');
    w.now += 121_000;
    expect(await w.c.hello(t)).toBeNull();
  });
  it('تذكرة لزوج آخر بالمعرّف نفسه مرفوضة', async () => {
    await w.come('p', 'a');
    expect(await w.c.hello(await seal(SECRET, 'ticket', { id: 'p', a: 'zz', b: 'pb', u: 'zz' }, 120, w.now))).toBeNull();
  });
  it('طلب واحد لكل طالب: الجديد يلغي المنتظر، ولا يمس القائم', async () => {
    const t = (id: string, u: string) => seal(SECRET, 'ticket', { id, a: 'pa', b: 'pb', u }, 120, w.now);
    await w.come('p', 'a');
    await w.c.hello(await t('p2', 'pa'));
    expect(w.all('pa', 'end').at(-1)).toMatchObject({ id: 'p', why: 'other' });
    await w.c.hello(await t('p2', 'pb')); w.here.add('pb');
    await w.pass(2000);
    expect(w.opened).toEqual(['p2']);
    await w.c.hello(await t('p3', 'pa'));
    expect(w.all('pa', 'end').at(-1)).toMatchObject({ id: 'p3', why: 'other' });
    expect(w.rooms.has('p2')).toBe(true);
  });
});

describe('البوابات', () => {
  const held = async (why: string) => { await w.come('p', 'a', 'b'); await w.pass(5000); expect(w.opened).toEqual([]); expect(w.st('pa')).toMatchObject({ st: 'queue', why, pos: 1 }); };
  it('درس مباشر: ينتظر، ويبدأ بعد انتهائه بثلاث دقائق، ولا تُقطع القائمة', async () => {
    await w.come('o', 'a', 'b');
    await w.pass(5000);
    w.live = true;
    await w.pass(5000);
    await w.come('p', 'a', 'b');
    await w.pass(40 * MIN);
    expect(w.st('pa')).toMatchObject({ st: 'queue', why: 'live', pos: 1 }); // وقت الدرس لا يُحسب من الثلاثين
    expect(w.opened).toEqual(['o']);
    expect(w.rooms.has('o')).toBe(true);
    w.live = false;
    await w.pass(2 * MIN + 50_000);
    expect(w.opened).toEqual(['o']);
    expect(w.st('pa')).toMatchObject({ why: 'cool' });
    await w.pass(30_000);
    expect(w.opened).toEqual(['o', 'p']);
  });
  it('تعذرت معرفة حال الدرس: لا جلسة', async () => { w.live = null; w.now += 20_000; await held('busy'); });
  it('تعذر قياس الحمل دقيقة: لا جلسة', async () => { w.load = null; await w.pass(MIN + 5000); await held('busy'); });
  it.each<[string, Partial<Sample>]>([['المعالج', { cpu: 0.8 }], ['الذاكرة', { memMb: 900 }], ['حزم ساقطة', { drops: 60 }], ['نواة واحدة', { core: 0.95 }], ['Steal', { steal: 0.08 }], ['ذروة', { cpu: 0.95 }]])('%s: لا جلسة، وتعود بعد ثلاث دقائق هدوء', async (_, x) => {
    w.load = { ...fine, ...x };
    await w.pass(70_000);
    await held('busy');
    w.load = fine;
    await w.pass(2 * MIN);
    expect(w.opened).toEqual([]);
    await w.pass(3 * MIN);
    expect(w.opened).toEqual(['p']);
  });
  it('فوق 70٪: زوج كل دقيقة', async () => {
    w.load = { ...fine, cpu: 0.72 };
    await w.pass(MIN);
    for (const p of ['p', 'q']) await w.come(p, 'a', 'b');
    await w.pass(50_000);
    expect(w.opened).toEqual(['p']);
    await w.pass(15_000);
    expect(w.opened).toEqual(['p', 'q']);
  });
  it('السقف، ثم أول مقعد يخلو للأول في الترتيب', async () => {
    w.c.change({ cap: 1 });
    for (const p of ['p', 'q', 'r']) await w.come(p, 'a', 'b');
    await w.pass(MIN);
    expect(w.st('qa')).toMatchObject({ why: 'full', pos: 1 });
    await w.c.says('pa', { t: 'bye' });
    await w.pass(3000);
    expect(w.opened).toEqual(['p', 'q']);
  });
  it('إيقاف الأدمن: القائمة تستمر، والمنتظر يحفظ مكانه ويقرأ الرسالة، والجديد يُعتذر له', async () => {
    await w.come('o', 'a', 'b');
    await w.pass(3000);
    await w.come('p', 'a', 'b');
    w.c.change({ on: false, msg: 'نعود بعد العشاء' });
    await w.pass(MIN);
    expect(w.st('pa')).toMatchObject({ st: 'queue', why: 'off', msg: 'نعود بعد العشاء' });
    expect(w.rooms.has('o')).toBe(true);
    await w.come('n', 'a');
    expect(w.last('na', 'end')).toMatchObject({ why: 'off', msg: 'نعود بعد العشاء' });
    w.c.change({ on: true });
    await w.pass(3000);
    expect(w.opened).toEqual(['o', 'p']);
  });
  it('إيقاف مجدول', async () => {
    w.c.change({ windows: [{ from: w.now - 1000, to: w.now + 5 * MIN }] });
    await w.come('p', 'a');
    expect(w.last('pa', 'end')).toMatchObject({ why: 'off' });
    await w.pass(6 * MIN);
    await w.come('q', 'a', 'b');
    await w.pass(2000);
    expect(w.opened).toEqual(['q']);
  });
  it('الجلسات التي قد تمتد إلى درس قادم: جدول التقرير', () => {
    expect([120, 130, 140, 150, 160, 170, 180].map((n) => Math.min(20, mayOverlap(n, K)))).toEqual([20, 16, 13, 9, 5, 2, 0]);
  });
  it('درس كبير قريب يمنع ما يمتد إليه، وما قبله لا يُقيَّد، وتأخره نصف ساعة يرفع القيد', async () => {
    w.c.schedule([{ id: 'l', at: w.now + 46 * MIN, people: 200 }]);
    await w.come('p', 'a', 'b');
    await w.pass(3000);
    expect(w.opened).toEqual(['p']);
    await w.pass(2 * MIN);
    await w.come('q', 'a', 'b');
    await w.pass(MIN);
    expect(w.st('qa')).toMatchObject({ why: 'soon' });
    w.now += 74 * MIN;
    await w.come('r', 'a', 'b');
    await w.pass(MIN);
    expect(w.opened).toContain('r');
  });
  it('علّمه الأدمن كبيرًا', async () => {
    w.c.schedule([{ id: 'l', at: w.now + 30 * MIN, people: 20 }]);
    w.c.change({ big: ['l'] });
    await held('soon');
  });
});

describe('الطابور', () => {
  beforeEach(() => w.c.change({ cap: 1 }));
  const busy = async () => { await w.come('o', 'a', 'b'); await w.pass(3000); };
  const free = async () => { await w.c.says('oa', { t: 'bye' }); await w.pass(2000); };
  it('الغائب يُخبر مرة، ويتقدم الجاهز، ثم يعود الغائب إلى مكانه', async () => {
    await busy();
    await w.come('p', 'a', 'b'); await w.come('q', 'a', 'b');
    w.away('pb');
    await w.pass(3 * MIN);
    w.c.change({ cap: 2 });
    await w.pass(2000);
    expect(w.called).toEqual(['pb']);
    expect(w.opened).toEqual(['o', 'q']);
    expect(w.st('pa')).toMatchObject({ st: 'queue', pos: 1, told: true });
    await w.come('p', 'b');
    w.c.change({ cap: 3 });
    await w.pass(25_000);
    expect(w.opened).toEqual(['o', 'q', 'p']);
    expect(w.called).toEqual(['pb']);
  });
  it('ولم يعد: يُحذف عند الدور التالي', async () => {
    await busy();
    await w.come('p', 'a', 'b'); await w.come('q', 'a', 'b');
    w.away('pb');
    await w.pass(3 * MIN);
    w.c.change({ cap: 3 });
    await w.pass(70_000);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'away' });
  });
  it('أُغلق التطبيق قبل لحظات: يحفظ مكانه دقيقتين دون إشعار', async () => {
    await busy();
    await w.come('p', 'a', 'b');
    w.away('pb');
    await free();
    await w.pass(MIN);
    expect(w.called).toEqual([]);
    await w.come('p', 'b');
    await w.pass(2000);
    expect(w.opened).toEqual(['o', 'p']);
  });
  it('لم يجب هاتف خلال عشر ثوان: لا غرفة، ويبقى الزوج', async () => {
    await w.come('p', 'a', 'b');
    w.here.delete('pb');
    await w.pass(12_000);
    expect(w.opened).toEqual([]);
    expect(w.st('pa')).toMatchObject({ st: 'queue', mate: false });
  });
  it('ألغى أحدهما: يعلم الآخر', async () => {
    await busy();
    await w.come('p', 'a', 'b');
    await w.c.says('pa', { t: 'bye' });
    expect(w.last('pb', 'end')).toMatchObject({ why: 'cancel', me: false });
    expect(w.last('pa', 'end')).toMatchObject({ why: 'cancel', me: true });
  });
  it('ثلاثون دقيقة على الأكثر', async () => {
    await busy();
    await w.come('p', 'a', 'b');
    await w.pass(31 * MIN);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'long' });
  });
  it('ممتلئ عند أربعين زوجًا', async () => {
    await busy();
    for (let i = 0; i < 41; i++) await w.come(`x${i}`, 'a', 'b');
    expect(w.last('x39a', 'end')).toBeUndefined();
    expect(w.last('x40a', 'end')).toMatchObject({ why: 'full' });
  });
  it('إعادة تشغيل المنظّم: الترتيب كما كان، والجلسة القائمة تستمر', async () => {
    await busy();
    await w.come('p', 'a', 'b'); await w.come('q', 'a', 'b');
    const x = new World(w.saved!, w.now + 5000);
    x.rooms = w.rooms;
    await x.pass(10_000);
    expect(x.rooms.has('o')).toBe(true);
    for (const p of ['q', 'p', 'o']) await x.come(p, 'a', 'b');
    expect(x.last('oa', 'go')).toBeTruthy();
    await x.pass(2000);
    expect(x.st('pa')).toMatchObject({ pos: 1 });
    expect(x.st('qa')).toMatchObject({ pos: 2 });
    await x.pass(2 * MIN);
    expect(x.rooms.has('o')).toBe(true);
  });
});

describe('الانقطاع والإغلاق', () => {
  const begin = async () => { await w.come('p', 'a', 'b'); await w.pass(5000); };
  it('لم يدخلها أحد: دقيقة', async () => {
    await w.come('p', 'a', 'b');
    await w.pass(1000);
    w.rooms.set('p', []); w.here.clear();
    await w.pass(57_000);
    expect(w.rooms.has('p')).toBe(true);
    await w.pass(5000);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'none' });
    expect(w.rooms.has('p')).toBe(false);
  });
  it('دخل واحد فقط: دقيقتان', async () => {
    await w.come('p', 'a', 'b');
    await w.pass(1000);
    w.rooms.set('p', ['a']);
    await w.pass(110_000);
    expect(w.rooms.has('p')).toBe(true);
    await w.pass(12_000);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'one' });
  });
  it('انقطع أحدهما ثم عاد قبل ثلاث دقائق برمز جديد، ثم لم يعد', async () => {
    await begin();
    w.leave('p', 'pb'); w.away('pb');
    await w.pass(2 * MIN + 50_000);
    expect(w.st('pa')).toMatchObject({ st: 'on', mate: false });
    await w.come('p', 'b');
    expect(w.all('pb', 'go')).toHaveLength(2);
    await w.pass(10_000);
    expect(w.st('pa')).toMatchObject({ st: 'on', mate: true });
    w.leave('p', 'pb');
    await w.pass(3 * MIN + 10_000);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'conn' });
  });
  it('فقد خادم الصوت الغرفة (أُعيد تشغيله): طلب العودة يفتحها من جديد', async () => {
    await begin();
    w.rooms.delete('p');
    const n = w.opened.length;
    await w.c.says('pa', { t: 'join' });
    expect(w.opened.length).toBe(n + 1);
    expect(w.all('pa', 'go')).toHaveLength(2);
  });

  it('انقطع الاثنان: دقيقة', async () => {
    await begin();
    w.leave('p', 'pa'); w.leave('p', 'pb');
    await w.pass(70_000);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'conn' });
  });
  it('خمس وأربعون دقيقة، وإيصال موقّع بالمدة والطرفين، ويجده من عاد متأخرًا', async () => {
    await begin();
    w.away('pb');
    await w.pass(45 * MIN);
    const e = w.last('pa', 'end');
    expect(e.why).toBe('time');
    const r = await unseal<Receipt>(SECRET, 'receipt', e.receipt, w.now);
    expect(r).toMatchObject({ id: 'p', a: 'pa', b: 'pb', why: 'time' });
    expect(r!.sec).toBeGreaterThan(44 * 60);
    expect(r!.to - r!.from).toBe(45 * 60);
    await w.c.hello(await w.ticket('p', 'pb'));
    expect(w.last('pb', 'end')).toMatchObject({ why: 'time', receipt: e.receipt });
  });
  it('أنهاها أحدهما', async () => {
    await begin();
    await w.c.says('pb', { t: 'bye' });
    await flush();
    expect(w.last('pa', 'end')).toMatchObject({ why: 'left', me: false });
    expect(w.last('pb', 'end')).toMatchObject({ why: 'left', me: true });
    expect(w.last('pa', 'end').receipt).not.toBe('');
  });
  it('الإنهاء الطارئ: عشر ثوان للحفظ، ثم تُغلق كلها، ولا يبدأ غيرها', async () => {
    await begin();
    await w.come('q', 'a', 'b');
    expect(w.c.kill()).toBe(1);
    expect(w.last('pa', 'kill')).toMatchObject({ in: 10_000 });
    await w.pass(8000);
    expect(w.rooms.has('p')).toBe(true);
    await w.pass(3000);
    expect(w.last('pa', 'end')).toMatchObject({ why: 'admin' });
    expect(w.rooms.size).toBe(0);
    await w.pass(MIN);
    expect(w.opened).toEqual(['p']);
    expect(w.st('qa')).toMatchObject({ st: 'queue', why: 'off' });
  });
  it('غرفة ليست لجلسة تُغلق', async () => {
    w.rooms.set('ghost', ['a']);
    await w.pass(5000);
    expect(w.rooms.size).toBe(0);
  });
});

describe('الحمل والجودة', () => {
  it('جلسة واحدة سيئة شبكةُ صاحبها، وربع الجلسات معًا من الخادم: أربعة مقاعد أقل إلى الغد', async () => {
    w.c.change({ cap: 12 });
    for (const p of ['p', 'q', 'r']) await w.come(p, 'a', 'b');
    await w.pass(50_000);
    const bad = (u: string) => w.c.says(u, { t: 'q', loss: 0.05, rtt: 60 });
    const good = (u: string) => w.c.says(u, { t: 'q', loss: 0, rtt: 60 });
    await bad('pa'); await good('qa'); await good('ra');
    await w.pass(2000);
    expect(w.c.cap).toBe(12);
    await bad('qb');
    await w.pass(2000);
    expect(w.c.cap).toBe(8);
    expect(w.c.view()).toMatchObject({ why: 'busy', reason: 'sound' });
    w.now += 24 * 60 * MIN;
    expect(w.c.cap).toBe(12);
  });
  it('تضاعف زمن الاستجابة لدى الجميع دقيقة', () => {
    const l = new Load(() => K, 0), q = (rtt: number, at: number) => [[{ loss: 0, rtt, at }], [{ loss: 0, rtt, at }]];
    for (let t = 0; t < 100_000; t += 1000) l.sound(q(60, t), t);
    for (let t = 100_000; t < 150_000; t += 1000) l.sound(q(200, t), t);
    expect(l.soundBad).toBe(false);
    for (let t = 150_000; t < 165_000; t += 1000) l.sound(q(200, t), t);
    expect(l.soundBad).toBe(true);
  });
  it('الإعدادات: ما لا يصح لا يُقبل', () => {
    expect(mergeSettings(settings0(), { cap: 500, on: 'x', windows: [{ from: 5, to: 1 }], k: { pace: -1, stop: 0.7, evil: 1 } })).toEqual({ ...settings0(), k: { stop: 0.7 } });
  });
});

it('نسخة التوقيع المشتركة مطابقة لأصلها', () => {
  expect(readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n')).toBe(render(readFileSync(SOURCE, 'utf8')));
});
