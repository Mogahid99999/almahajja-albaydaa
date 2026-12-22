/**
 * 0190/0192 on STAGING: a live recitation between two companions, as the
 * database sees it: asked, answered, held once; and the edge function
 * pair-session, run here in place of its server.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { newId } from '@/hifz/engine/events';
import { seal, unseal, type Ticket } from '../../supabase/functions/_shared/pairSeal';

const url = process.env.STAGING_EXPO_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.STAGING_EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.STAGING_SUPABASE_SECRET_KEY || process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service: SupabaseClient = createClient(url, serviceKey, opts);
const SECRET = 'contract-test-secret-contract-test';
const run = Date.now();
const made: string[] = [];
const today = Math.floor((Date.now() + 3 * 36e5) / 864e5);
const ok = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

jest.mock('jsr:@supabase/supabase-js@2', () => jest.requireActual('@supabase/supabase-js'), { virtual: true });
let serve: (r: Request) => Promise<Response>;
const told: { url: string; body: string }[] = [];

type Person = { uid: string; c: SupabaseClient; token: string };
async function person(tag: string): Promise<Person> {
  const email = `hifz-pair-${tag.charCodeAt(0)}-${run}@example.com`;
  const password = `Tajriba-${run}-pw`;
  const u = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }) as never as { data: { user: { id: string } }; error: unknown }).user;
  made.push(u.id);
  ok(await service.from('profiles').update({ display_name: `تجربة ${tag}`, gender: 'male' }).eq('id', u.id));
  const c = createClient(url, anonKey, opts);
  const s = ok(await c.auth.signInWithPassword({ email, password }) as never as { data: { session: { access_token: string } }; error: unknown });
  return { uid: u.id, c, token: s.session.access_token };
}
const call = async (p: Person | null, body: object): Promise<{ s: number; r: any }> => {
  const x = await serve(new Request('http://x/', { method: 'POST', headers: p ? { Authorization: `Bearer ${p.token}` } : {}, body: JSON.stringify(body) }));
  return { s: x.status, r: await x.json() };
};
const social = async (p: Person, acts: object[] = []) => ok(await p.c.rpc('hifz_social', { p: { day: today, acts } })) as any;
const act = async (p: Person, op: string, body: object = {}) => {
  const r = await social(p, [{ id: newId(), op, ...body }]);
  return r.done[0][1] as string | null;
};
const notes = async (p: Person) => ok(await service.from('notifications').select('type, title').eq('user_id', p.uid)) as { type: string; title: string }[];

let A: Person, B: Person, C: Person, k: string;
const flag = (value: string) => service.from('app_config').upsert({ key: 'hifz_pair_enabled', value });
beforeAll(async () => {
  (globalThis as any).Deno = {
    env: { get: (n: string) => ({ SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey, PAIR_SECRET: SECRET, PAIR_COORDINATOR_URL: 'https://pair.test' })[n] },
    serve: (f: typeof serve) => void (serve = f),
  };
  const real = globalThis.fetch;
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (u, i) => {
    if (String(u).startsWith('https://pair.test')) return told.push({ url: String(u), body: String(i?.body) }), new Response('{}');
    return real(u, i);
  });
  require('../../supabase/functions/pair-session/index.ts');
  await flag('all');
  [A, B, C] = await Promise.all([person('أ'), person('ب'), person('ج')]);
  await act(A, 'invite', { to: B.uid });
  const c = (await social(B)).in[0].c;
  expect(await act(B, 'accept', { ref: c })).toBeNull();
  k = c;
}, 90000);
afterAll(async () => {
  await flag('off');
  for (const id of made) await service.auth.admin.deleteUser(id);
  jest.restoreAllMocks();
}, 60000);

test('asked, accepted, recited, and noted once', async () => {
  const id = newId();
  const a = await call(A, { op: 'ask', id, c: k, first: false });
  expect(a.r).toMatchObject({ id, ws: 'wss://pair.test/ws' });
  expect(await unseal<Ticket>(SECRET, 'ticket', a.r.ticket)).toMatchObject({ id, a: A.uid, b: B.uid, u: A.uid });
  expect((await social(B)).pair).toMatchObject({ id, mine: false, first: false, st: 'ask' });
  // Only a third is not in it; only the one who was asked may accept.
  expect((await call(C, { op: 'yes', id })).r).toEqual({ why: 'gone' });
  expect((await call(A, { op: 'yes', id })).r).toEqual({ why: 'gone' });
  expect((await call(B, { op: 'again', id })).r).toEqual({ why: 'gone' });
  const b = await call(B, { op: 'yes', id });
  expect(await unseal<Ticket>(SECRET, 'ticket', b.r.ticket)).toMatchObject({ id, a: A.uid, b: B.uid, u: B.uid });
  expect((await call(B, { op: 'again', id })).r.ticket).toBeTruthy();

  const now = Math.floor(Date.now() / 1000);
  const receipt = await seal(SECRET, 'receipt', { id, a: A.uid, b: B.uid, from: now - 1600, to: now, sec: 1570, why: 'left' }, 60);
  const forged = await seal('another-secret-another-secret-another', 'receipt', { id, a: A.uid, b: B.uid, from: now - 1600, to: now, sec: 1570, why: 'left' }, 60);
  expect((await call(B, { op: 'finish', receipt: forged })).s).toBe(400);
  expect((await call(B, { op: 'finish', receipt })).r).toEqual({ ok: true });
  expect((await call(A, { op: 'finish', receipt })).r).toEqual({ ok: false });
  const s = await social(A);
  expect(s.pair).toBeNull();
  expect(s.feed.filter((x: any) => x.k === 'pair')).toEqual([expect.objectContaining({ t: '26', by: 'sys' })]);
}, 60000);

test('a shared goal of recitations together counts them', async () => {
  expect(await act(A, 'goal', { c: k, m: 'each', v: 'pair', k: 2, days: 7 })).toBe('bad');
  expect(await act(A, 'goal', { c: k, m: 'co', v: 'pair', k: 2, days: 7 })).toBeNull();
  const g = (await social(B)).goals[0];
  expect(await act(B, 'goal_yes', { c: k, ref: g.id })).toBeNull();
  expect((await social(A)).goals[0]).toMatchObject({ v: 'pair', k: 2, all: 50 });
}, 60000);

test('two who ask in the same moment meet in one request; declined, the one who waits is told', async () => {
  const [x, y] = [newId(), newId()];
  const r = await Promise.all([call(A, { op: 'ask', id: x, c: k, first: true }), call(B, { op: 'ask', id: y, c: k, first: true })]);
  expect(r.filter((z) => z.r.ticket)).toHaveLength(1);
  const his = r.find((z) => z.r.why)!;
  const mine = r.find((z) => z.r.ticket)!.r.id;
  expect(his.r).toEqual({ why: 'his', id: mine });
  const other = mine === x ? B : A;
  expect((await call(other, { op: 'no', id: mine })).s).toBe(200);
  expect(await unseal(SECRET, 'edge', told.at(-1)!.body)).toMatchObject({ op: 'decline', id: mine });
  expect((await call(other, { op: 'yes', id: mine })).r).toEqual({ why: 'gone' });
}, 60000);

test('late, or no longer companions: gone', async () => {
  const id = newId();
  await call(A, { op: 'ask', id, c: k, first: true });
  ok(await service.from('quran_pairs').update({ at: new Date(Date.now() - 6 * 6e4).toISOString() }).eq('id', id));
  expect((await social(B)).pair).toBeNull();
  expect((await call(B, { op: 'yes', id })).r).toEqual({ why: 'gone' });
  expect((await call(A, { op: 'ask', id: newId(), c: newId(), first: true })).r).toEqual({ why: 'gone' });
}, 60000);

test('a time to recite together: proposed, agreed on, taken back', async () => {
  const due = Math.floor(Date.now() / 1000) + 7200;
  expect(await act(A, 'date', { c: k, first: true, due: due - 1e5 })).toBe('bad');
  expect(await act(A, 'date', { c: k, first: true, due })).toBeNull();
  const d = (await social(B)).dates[0];
  expect(d).toMatchObject({ mine: false, st: 'ask', at: due });
  expect(await act(A, 'date_yes', { c: k, ref: d.id })).toBe('gone');
  expect(await act(B, 'date_yes', { c: k, ref: d.id })).toBeNull();
  expect((await social(A)).dates[0].st).toBe('yes');
  expect(await act(A, 'date_off', { c: k, ref: d.id })).toBeNull();
  expect((await social(B)).dates).toEqual([]);
}, 60000);

test('what is the coordinator\'s alone, and the admin\'s alone', async () => {
  for (const [f, a] of [['quran_pair_finish', { p: {} }], ['quran_pair_soon', {}], ['quran_pair_called', { p_to: A.uid, p_id: newId() }], ['quran_pair_admin', { p: { op: 'get' } }]] as const)
    expect((await A.c.rpc(f, a as never)).error).toBeTruthy();
  for (const t of ['quran_pairs', 'quran_pair_log']) expect((await A.c.from(t).select('*').limit(1)).error).toBeTruthy();
  expect((await call(null, { back: await seal(SECRET, 'ticket', { op: 'soon' }, 60) })).s).toBe(403);
  const soon = await call(null, { back: await seal(SECRET, 'back', { op: 'soon' }, 60) });
  expect(Array.isArray(soon.r.soon)).toBe(true);
  expect((await call(null, { op: 'ask', id: newId() })).s).toBe(401);
  // «Your turn came»: only for a request that was accepted, to one of its two.
  const id = newId();
  await call(A, { op: 'ask', id, c: k, first: true });
  await call(B, { op: 'yes', id });
  const before = (await notes(B)).length;
  for (const to of [B.uid, C.uid]) await call(null, { back: await seal(SECRET, 'back', { op: 'call', to, id }, 60) });
  expect((await notes(B)).length).toBe(before + 1);
  expect(await notes(C)).toEqual([]);
}, 60000);

test('the flag off: nobody', async () => {
  await flag('off');
  expect((await call(A, { op: 'ask', id: newId(), c: k, first: true })).s).toBe(403);
  await flag('all');
}, 30000);
