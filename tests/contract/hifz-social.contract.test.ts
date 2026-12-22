/**
 * 0190 on STAGING: «معًا». Who may be a companion, what each is told of the
 * other, the limits, and that the comparison counts as the app counts and
 * answers no identifiers.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { takeBatch } from '@/hifz/db/sync';
import { commit } from '@/hifz/db/store';
import { newId, type HifzEvent } from '@/hifz/engine/events';
import { newFaces, regularity, reviewFaces, weekStart } from '@/hifz/engine/metrics';
import type { Op, Social, SocialReply, Why } from '@/hifz/social/types';
import { nodeDb } from '@/hifz/testing/nodeDb';

const url = process.env.STAGING_EXPO_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.STAGING_EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.STAGING_SUPABASE_SECRET_KEY || process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service: SupabaseClient = createClient(url, serviceKey, opts);
const run = Date.now();
const password = `Tajriba-${run}-pw`;
const made: string[] = [];
const flags: { key: string; value: string }[] = [];
const ok = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

async function account(tag: string, gender: 'male' | 'female' = 'male') {
  const email = `hifz-social-${made.length}-${newId().slice(-12)}-${run}@example.com`;
  const u = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }) as never as { data: { user: { id: string } }; error: unknown }).user;
  made.push(u.id);
  ok(await service.from('profiles').update({ display_name: `تجربة ${tag} ${run}`, gender }).eq('id', u.id));
  return { email, uid: u.id, name: `تجربة ${tag} ${run}` };
}
async function person(tag: string, gender: 'male' | 'female' = 'male') {
  const a = await account(tag, gender);
  const c = createClient(url, anonKey, opts);
  ok(await c.auth.signInWithPassword({ email: a.email, password }) as never);
  return { ...a, c };
}
type Person = Awaited<ReturnType<typeof person>>;
const today = Math.floor(Date.now() / 864e5);
const ask = async (p: Person, acts: Record<string, unknown>[] = [], more: Record<string, unknown> = {}): Promise<SocialReply> =>
  ok(await p.c.rpc('hifz_social', { p: { day: today, st: 0, wd: [], acts, ...more } }) as { data: SocialReply; error: unknown });
/** Does one thing; why not, and what is so now. */
async function act(p: Person, op: Op, body: Record<string, unknown> = {}): Promise<[Why | null, Social]> {
  const id = newId();
  const r = await ask(p, [{ id, op, ...body }]);
  expect(r.done.map((d) => d[0])).toEqual([id]);
  return [r.done[0][1], r];
}
async function record(p: Person, events: HifzEvent[]): Promise<void> {
  const db = await nodeDb();
  await commit(db, { events }, Date.now());
  ok(await p.c.rpc('hifz_sync', { p: { uid: p.uid, ...(await takeBatch(db, Date.now())) } }) as { data: unknown; error: unknown });
}
const ev = (over: Partial<HifzEvent>): HifzEvent => ({ id: newId(), day: today, kind: 'new', self: 2, edited_at: 0, ...over });
const told = async (uid: string) => ok(await service.from('notifications').select('type, title').eq('user_id', uid).in('type', ['quran_companion_request', 'quran_companion_activity'])) as { type: string; title: string }[];
async function pair(x: Person, y: Person): Promise<string> {
  expect((await act(x, 'invite', { to: y.uid }))[0]).toBeNull();
  const c = (await ask(y)).in.find((i) => i.id === x.uid)!.c;
  const [why, r] = await act(y, 'accept', { ref: c });
  expect(why).toBeNull();
  expect(r.mate?.id).toBe(x.uid);
  return c;
}

let A: Person, B: Person, C: Person, D: Person, F: Person;
beforeAll(async () => {
  for (const key of ['hifz_enabled', 'hifz_social_enabled']) {
    flags.push({ key, value: ok(await service.from('app_config').select('value').eq('key', key).single())!.value as string });
    ok(await service.from('app_config').upsert({ key, value: 'all' }));
  }
  // Staging alone: the groups of this test are its own.
  ok(await service.from('hifz_compare_members').delete().gte('since', 0));
  ok(await service.from('hifz_compare_weeks').delete().gte('week', 0));
  [A, B, C, D, F] = await Promise.all([person('أ'), person('ب'), person('ج'), person('د'), person('هـ', 'female')]);
}, 90000);
afterAll(async () => {
  for (const f of flags) await service.from('app_config').upsert(f);
  for (const id of made) await service.auth.admin.deleteUser(id);
}, 90000);

test('whom one may invite: not the other gender, not a guest, not oneself, not one who blocked', async () => {
  expect((await act(A, 'invite', { to: F.uid }))[0]).toBe('no');
  expect((await act(A, 'invite', { to: A.uid }))[0]).toBe('no');
  const g = createClient(url, anonKey, opts);
  const guest = ok(await g.auth.signInAnonymously() as never as { data: { user: { id: string } }; error: unknown }).user;
  made.push(guest.id);
  expect((await act(A, 'invite', { to: guest.id }))[0]).toBe('no');
  expect((await g.rpc('hifz_social', { p: { day: today, acts: [] } })).error).toBeTruthy();
  expect((await g.rpc('quran_companion_search', { p_q: 'تجربة' })).error).toBeTruthy();

  const seen = async (p: Person) => (ok(await p.c.rpc('quran_companion_search', { p_q: String(run) })) as { id: string }[]).map((x) => x.id).sort();
  expect(await seen(A)).toEqual([B.uid, C.uid, D.uid].sort());
  await act(B, 'block', { to: A.uid });
  expect(await seen(A)).not.toContain(B.uid);
  expect(await seen(B)).not.toContain(A.uid);
  expect((await act(A, 'invite', { to: B.uid }))[0]).toBe('no');
  expect((await act(B, 'invite', { to: A.uid }))[0]).toBe('no');
  await act(B, 'unblock', { to: A.uid });
  expect(await seen(A)).toContain(B.uid);
}, 60000);

test('invitations: one between two, withdrawn, turned down, expired', async () => {
  await act(A, 'invite', { to: B.uid });
  const [again, r] = await act(A, 'invite', { to: B.uid });
  expect([again, r.out.length]).toEqual([null, 1]);
  const c = r.out[0].c;
  // Neither the one who sent it nor a third can accept it.
  expect((await act(A, 'accept', { ref: c }))[0]).toBe('gone');
  expect((await act(C, 'accept', { ref: c }))[0]).toBe('gone');
  expect((await ask(C)).in).toEqual([]);
  ok(await service.from('quran_companions').update({ asked_at: new Date(Date.now() - 8 * 864e5).toISOString() }).eq('id', c));
  expect((await act(B, 'accept', { ref: c }))[0]).toBe('gone');
  // An expired one does not stand in the way, and was not a refusal.
  expect((await act(A, 'invite', { to: B.uid }))[0]).toBeNull();
  const [, withdrawn] = await act(A, 'cancel', { ref: (await ask(A)).out[0].c });
  expect(withdrawn.out).toEqual([]);
  expect((await act(A, 'invite', { to: B.uid }))[0]).toBeNull();
  await act(B, 'decline', { ref: (await ask(B)).in[0].c });
  expect((await act(A, 'invite', { to: B.uid }))[0]).toBe('limit');
}, 60000);

test('two acceptances in the same instant: one companion, never two', async () => {
  await act(C, 'invite', { to: B.uid });
  await act(D, 'invite', { to: C.uid });
  const toB = (await ask(B)).in[0].c;
  const toC = (await ask(C)).in[0].c;
  const r = await Promise.all([act(B, 'accept', { ref: toB }), act(C, 'accept', { ref: toC })]);
  expect(r.filter(([why]) => why === null)).toHaveLength(1);
  const slots = ok(await service.from('quran_companion_slots').select('user_id').in('user_id', [B.uid, C.uid, D.uid])) as unknown[];
  expect(slots).toHaveLength(2);
  const snap = await ask(C);
  expect([snap.in, snap.out]).toEqual([[], []]);
  await act(C, 'end', { c: snap.mate!.c });
  expect((await ask(B)).mate ?? (await ask(D)).mate).toBeNull();
}, 60000);

test('what the companion is told: what is allowed, field by field, and nothing else', async () => {
  const c = await pair(A, C);
  await record(C, [
    ev({ nw: [[5672, 5700]], mst: [[5673, 5673]], note: 'سرّي' } as Partial<HifzEvent>),
    ev({ kind: 'review', nw: undefined, ks: [[0, 20]], note: 'سرّي' }),
  ]);
  await ask(C, [], { st: 2 });
  await ask(C, [], { st: 2 });
  const s = await ask(A);
  const at = expect.any(Number);
  expect(s.mate).toEqual({ c, id: C.uid, name: C.name, ward: 2, days: 1 << (today - weekStart(today)), rem: 0, msg: 0 });
  // «أتم ورده» once, however often it is said.
  expect(s.feed).toEqual([{ id: expect.any(String), k: 'done', by: 'him', at }, { id: expect.any(String), k: 'start', by: 'sys', at }]);
  expect(Object.keys(s).sort()).toEqual(['blocks', 'cmp', 'dates', 'day', 'done', 'feed', 'girl', 'goals', 'in', 'mate', 'out', 'pair', 'prefs']);
  expect(JSON.stringify(s)).not.toMatch(/سرّي|5672|5673|5700/);

  await act(C, 'prefs', { ward: false, reg: false, nt: { enc: false } });
  expect((await ask(A)).mate).toMatchObject({ ward: null, days: null });

  // Turned off: kept in the app, not told.
  const before = (await told(C.uid)).length;
  expect((await act(A, 'msg', { c, text: 'ثبّتك الله' }))[0]).toBeNull();
  expect(await told(C.uid)).toHaveLength(before);
  expect((await ask(C)).feed[0]).toMatchObject({ k: 'msg', by: 'him', t: 'ثبّتك الله' });
  await act(C, 'prefs', { ward: true, reg: true, nt: {} });

  // The tables themselves answer nobody.
  for (const t of ['quran_companions', 'quran_companion_slots', 'quran_companion_prefs', 'quran_companion_blocks', 'quran_companion_items', 'quran_shared_goals', 'hifz_wards', 'hifz_compare_members', 'hifz_compare_weeks', 'quran_ayah_weight'])
    expect((await A.c.from(t).select('*').limit(1)).error).toBeTruthy();
  for (const [f, p] of [['hifz_week_of', { p_user: C.uid, p_from: weekStart(today) }], ['hifz_social_act', { p_me: C.uid, p_day: today, a: {} }], ['hifz_compare_mine', { p_me: C.uid, p_day: today, p_wd: [] }]] as const)
    expect((await A.c.rpc(f, p)).error).toBeTruthy();
}, 60000);

test('a reminder a day, three words a day, each once however often it is sent', async () => {
  const c = (await ask(A)).mate!.c;
  const before = (await told(C.uid)).length;
  const rem = { id: newId(), op: 'rem', c };
  expect((await ask(A, [rem])).done[0][1]).toBeNull();
  expect((await ask(A, [rem])).done[0][1]).toBeNull(); // the phone was not told the first time
  expect((await act(A, 'rem', { c }))[0]).toBe('limit');
  const msg = { id: newId(), op: 'msg', c, text: 'بقي القليل' };
  const r = await ask(A, [msg, msg, { id: newId(), op: 'msg', c, text: 'أحسنت' }, { id: newId(), op: 'msg', c, text: 'رابعة' }]);
  expect(r.done.map((d) => d[1])).toEqual([null, null, null, 'limit']);
  expect(r.mate).toMatchObject({ rem: 1, msg: 3 });
  expect(await told(C.uid)).toHaveLength(before + 3);
  expect((await act(C, 'msg', { c, text: 'ط'.repeat(121) }))[0]).toBe('bad');
  expect((await act(C, 'msg', { c, text: '  ' }))[0]).toBe('bad');

  const x = (await ask(C)).feed.find((f) => f.k === 'msg')!;
  expect((await act(A, 'rx', { c, ref: x.id, n: 0 }))[0]).toBe('gone'); // not one's own
  expect((await act(C, 'rx', { c, ref: x.id, n: 1 }))[0]).toBeNull();
  expect((await ask(A)).feed.find((f) => f.id === x.id)).toMatchObject({ rx: 1 });

  // A report reaches the administration with its text, from a companion alone.
  expect((await B.c.rpc('report_content', { p_content_type: 'companion', p_content_id: x.id })).error).toBeTruthy();
  ok(await C.c.rpc('report_content', { p_content_type: 'companion', p_content_id: x.id, p_reason: 'إزعاج' }) as { data: unknown; error: unknown });
  expect(ok(await service.from('content_reports').select('content_type, reason').eq('content_id', x.id))).toEqual([{ content_type: 'companion', reason: 'إزعاج' }]);
}, 60000);

test('a shared goal: starts with both, and counts the passage agreed on alone', async () => {
  const c = (await ask(A)).mate!.c;
  const id = newId();
  expect((await ask(A, [{ id, op: 'goal', c, m: 'each', v: 'review', a: 0, b: 6, days: 7 }])).done[0][1]).toBeNull();
  expect((await act(A, 'goal_yes', { c, ref: id }))[0]).toBe('gone'); // the other agrees, not oneself
  expect((await ask(C)).goals[0]).toEqual({ id, mine: false, m: 'each', v: 'review', a: 0, b: 6, days: 7, st: 'ask' });
  const [why, on] = await act(C, 'goal_yes', { c, ref: id });
  expect(why).toBeNull();
  // C reviewed 0–20 today already: the goal knows its own seven alone.
  expect(on.goals[0]).toMatchObject({ st: 'on', from: today, me: 100, him: 0 });
  await record(A, [ev({ kind: 'review', nw: undefined, ks: [[0, 2]] })]);
  const half = (await ask(C)).goals[0].him!;
  expect(half).toBeGreaterThan(0);
  expect(half).toBeLessThan(100);
  for (const bad of [{ m: 'each', v: 'review', a: 0, b: 7000, days: 7 }, { m: 'each', a: 0, b: 5, days: 7 }, { m: 'each', v: 'new', a: 0, b: 5, days: 91 }, { m: 'co', v: 'new', days: 7 }, { m: 'co', v: 'days', k: 8, days: 7 }, { m: 'co', v: 'days', a: 0, b: 6, days: 7 }, { m: 'each', v: 'new', k: 605, days: 7 }, { m: 'each', v: 'exams', k: 1, days: 7 }])
    expect((await act(A, 'goal', { c, ...bad }))[0]).toBe('bad');
  // Shared: the same passage done by both counts once, an amount adds up.
  const [two, three] = [newId(), newId()];
  await ask(A, [{ id: two, op: 'goal', c, m: 'co', v: 'review', a: 0, b: 20, days: 60 }]);
  await ask(A, [{ id: three, op: 'goal', c, m: 'co', v: 'days', k: 4, days: 45 }]);
  await act(C, 'goal_yes', { c, ref: two });
  const [, co] = await act(C, 'goal_yes', { c, ref: three });
  expect(co.goals.find((g) => g.id === two)).toMatchObject({ me: 100, all: 100 });
  expect(co.goals.find((g) => g.id === three)).toMatchObject({ me: 25, him: 25, all: 50 });
  await act(C, 'goal_off', { c, ref: two });
  await act(A, 'goal', { c, m: 'each', v: 'new', a: 7, b: 20, days: 14 });
  expect((await act(C, 'goal', { c, m: 'co', v: 'memo', k: 3, days: 7 }))[0]).toBe('many');
  expect((await act(C, 'goal_off', { c, ref: id }))[1].goals.map((g) => g.id)).not.toContain(id);
}, 60000);

test('the end of a companionship: neither sees the other, and the next one begins clean', async () => {
  const c = (await ask(A)).mate!.c;
  const [, s] = await act(C, 'block', { to: A.uid });
  expect([s.mate, s.goals, s.feed]).toEqual([null, [], []]);
  const a = await ask(A);
  expect([a.mate, a.goals, a.feed]).toEqual([null, [], []]);
  expect((await act(A, 'msg', { c, text: 'بعد النهاية' }))[0]).toBe('gone');
  expect((await act(A, 'invite', { to: C.uid }))[0]).toBe('no');
}, 60000);

test('the comparison counts as the app does', async () => {
  const w = weekStart(today);
  const days = Array.from({ length: today - w + 1 }, (_, i) => w + i);
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const E: HifzEvent[] = [ev({ kind: 'prior', day: w - 3, nw: [[6000, 6100]], self: undefined }), ev({ day: w - 5, nw: [[5900, 5950]] }), ev({ day: w - 4, kind: 'remove', nw: undefined, rm: [[5900, 5920]], self: undefined })];
  for (let i = 0; i < 40; i++) {
    const a = 5880 + rnd(300);
    const seg: [number, number][] = [[a, a + rnd(40)]];
    const k = (['new', 'review', 'test', 'prior', 'external', 'new', 'review', 'quiz'] as const)[i % 8];
    E.push(ev({ day: days[rnd(days.length)], kind: k, nw: k === 'new' || k === 'prior' ? seg : undefined, ks: k === 'review' || k === 'test' || k === 'external' ? seg : undefined,
      ...(k === 'quiz' ? { self: undefined, quiz: [{ a: 54, b: 129, ty: 'dif', ok: true }] } : {}), ...(k === 'external' ? { src: 'review' } : {}), ...(k === 'prior' ? { self: undefined } : {}) } as Partial<HifzEvent>));
  }
  await record(D, E);
  const wd = [0, 2, 4, 6];
  const r = (await ask(D, [{ id: newId(), op: 'join' }], { wd })).cmp!;
  const me = r.weeks.find((x) => x.w === w)!;
  const faces = (v: number) => Math.round(v * 1e6);
  // Compared in whole millionths; the app adds in floating point.
  expect(Math.abs(me.nw - faces(newFaces(E, w, w + 6)))).toBeLessThanOrEqual(5);
  expect(Math.abs(me.rv - faces(reviewFaces(E, w, w + 6)))).toBeLessThanOrEqual(5);
  const reg = regularity(E, w, w + 6, [{ d: 0, L: wd }], today);
  expect([me.met, me.due]).toEqual([reg.met, reg.due]);
  // Other days chosen today hold from today on.
  const all = [0, 1, 2, 3, 4, 5, 6];
  const then = (await ask(D, [], { wd: all })).cmp!;
  const now = regularity(E, w, w + 6, [{ d: 0, L: wd }, { d: today, L: all }], today);
  expect([then.weeks[0].met, then.weeks[0].due]).toEqual([now.met, now.due]);
  expect(me.nw).toBeGreaterThan(0);
  expect(me.L).toEqual({ nw: null, rv: null, reg: null });
}, 60000);

test('seven are too few to show; eight are shown, with no names; leaving takes the rows away', async () => {
  const w = weekStart(today);
  const more = await Promise.all(Array.from({ length: 7 }, (_, i) => account(`م${i}`)));
  const g = (ok(await service.from('hifz_compare_weeks').select('grp').eq('user_id', D.uid).eq('week', w)) as { grp: number }[])[0].grp;
  const put = async (x: { uid: string }, i: number) => {
    ok(await service.from('hifz_compare_members').insert({ user_id: x.uid, since: today }));
    ok(await service.from('hifz_compare_weeks').insert({ week: w, user_id: x.uid, grp: g, nw: (i + 1) * 700000, rv: 0, act: 127, plan: 127 }));
  };
  for (let i = 0; i < 6; i++) await put(more[i], i);
  const mine = async () => (await ask(D, [], { wd: [0, 2, 4, 6] })).cmp!.weeks.find((x) => x.w === w)!;
  expect((await mine()).L).toEqual({ nw: null, rv: null, reg: null });
  await put(more[6], 6);
  const r = await mine();
  expect(r.L.nw).toEqual([10, 8, 7, 6, 4, 3, 1]);
  expect(Object.keys(r).sort()).toEqual(['L', 'due', 'met', 'nw', 'rv', 'w']);
  for (const x of more) expect(JSON.stringify(r)).not.toContain(x.uid);

  const [, s] = await act(D, 'leave');
  expect(s.cmp).toBeNull();
  expect(ok(await service.from('hifz_compare_weeks').select('week').eq('user_id', D.uid))).toEqual([]);
}, 90000);

test('the week is sorted once when many come at the same instant', async () => {
  const P = [A, B, C, D];
  ok(await service.from('hifz_compare_weeks').delete().eq('week', weekStart(today)));
  await Promise.all(P.map((p) => act(p, 'join')));
  const rows = ok(await service.from('hifz_compare_weeks').select('user_id').eq('week', weekStart(today))) as { user_id: string }[];
  expect(new Set(rows.map((x) => x.user_id)).size).toBe(rows.length);
  for (const p of P) expect(rows.map((x) => x.user_id)).toContain(p.uid);
}, 60000);

test('the flag off: the server answers nobody', async () => {
  ok(await service.from('app_config').upsert({ key: 'hifz_social_enabled', value: 'off' }));
  expect((await A.c.rpc('hifz_social', { p: { day: today, acts: [] } })).error).toBeTruthy();
  expect((await A.c.rpc('quran_companion_search', { p_q: 'تجربة' })).error).toBeTruthy();
  ok(await service.from('app_config').upsert({ key: 'hifz_social_enabled', value: 'all' }));
}, 30000);
