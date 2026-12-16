/**
 * Contract tests for 0186, STAGING: buddy requests are written only by the
 * RPCs, guests are refused, and the normal companion flows are unchanged.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.STAGING_EXPO_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.STAGING_EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.STAGING_SUPABASE_SECRET_KEY || process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service: SupabaseClient = createClient(url, serviceKey, opts);
const run = Date.now();
const password = `Tajriba-${run}-pw`;
const GUEST_REFUSED = 'يلزم إنشاء حساب لاستخدام رفيق الدرب';
const made: string[] = [];

type Person = { id: string; c: SupabaseClient };
let a: Person;
let b: Person;
let woman: Person;
let guest: Person;

async function setGender(id: string, gender: 'male' | 'female') {
  const { data, error } = await service
    .from('profiles')
    .update({ gender, display_name: `فحص ${id.slice(0, 4)}` })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  expect(data).toHaveLength(1);
}

async function student(tag: string, gender: 'male' | 'female'): Promise<Person> {
  const email = `buddy-${tag}-${run}@example.com`;
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  await setGender(data.user.id, gender);
  const c = createClient(url, anonKey, opts);
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user.id, c };
}

/** A row written as the server would, to set a scene the client must not be able to make. */
async function plant(from: string, to: string, status = 'pending') {
  const { data, error } = await service
    .from('buddy_requests')
    .insert({ from_user_id: from, to_user_id: to, status })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

const statusOf = async (id: string) =>
  (await service.from('buddy_requests').select('status').eq('id', id).maybeSingle()).data?.status;

beforeAll(async () => {
  a = await student('a', 'male');
  b = await student('b', 'male');
  woman = await student('w', 'female');
  const c = createClient(url, anonKey, opts);
  const g = await c.auth.signInAnonymously();
  if (g.error) throw g.error;
  guest = { id: g.data.user!.id, c };
  made.push(guest.id);
  await setGender(guest.id, 'male');
}, 60000);

afterEach(async () => {
  await service.from('buddy_requests').delete().in('from_user_id', made);
});

afterAll(async () => {
  for (const id of made) await service.auth.admin.deleteUser(id);
}, 60000);

describe('the hole', () => {
  test('a sender cannot accept their own invitation', async () => {
    const id = await plant(a.id, b.id);
    await a.c.from('buddy_requests').update({ status: 'accepted' }).eq('id', id);
    expect(await statusOf(id)).toBe('pending');
  });

  test('nobody can create a request or a pair directly, across genders or not', async () => {
    for (const to of [woman.id, b.id]) {
      for (const status of ['accepted', 'pending']) {
        const r = await a.c.from('buddy_requests').insert({ from_user_id: a.id, to_user_id: to, status });
        expect(r.error?.code).toBe('42501');
      }
    }
    const left = await service.from('buddy_requests').select('id').eq('from_user_id', a.id);
    expect(left.data).toEqual([]);
  });

  test('a recipient cannot rewrite or delete the row directly', async () => {
    const id = await plant(a.id, b.id);
    await b.c.from('buddy_requests').update({ status: 'accepted' }).eq('id', id);
    await b.c.from('buddy_requests').delete().eq('id', id);
    expect(await statusOf(id)).toBe('pending');
  });

  test('a guest can neither invite, answer, nor be invited', async () => {
    const sent = await guest.c.rpc('send_buddy_request', { p_to_user_id: a.id });
    expect(sent.error?.message).toBe(GUEST_REFUSED);
    const id = await plant(a.id, guest.id);
    for (const p_accept of [true, false]) {
      const r = await guest.c.rpc('respond_buddy_request', { p_request_id: id, p_accept });
      expect(r.error?.message).toBe(GUEST_REFUSED);
    }
    expect(await statusOf(id)).toBe('pending');
    const toGuest = await b.c.rpc('send_buddy_request', { p_to_user_id: guest.id });
    expect(toGuest.error?.message).toBe('لا يمكن إرسال هذه الدعوة');
  });

  test('an invalid request already in the table can be declined but not accepted', async () => {
    const id = await plant(a.id, woman.id);
    const yes = await woman.c.rpc('respond_buddy_request', { p_request_id: id, p_accept: true });
    expect(yes.error?.message).toBe('الدعوة لم تعد متاحة');
    const no = await woman.c.rpc('respond_buddy_request', { p_request_id: id, p_accept: false });
    expect(no.error).toBeNull();
    expect(await statusOf(id)).toBe('declined');
  });
});

describe('normal flows, with the calls the store build makes', () => {
  const outgoing = async (p: Person) =>
    (await p.c.from('buddy_requests').select('id, to_user_id').eq('from_user_id', p.id).eq('status', 'pending')).data!;

  test('invite, decline, invite again, withdraw', async () => {
    expect((await a.c.rpc('send_buddy_request', { p_to_user_id: b.id })).error).toBeNull();
    const [req] = await outgoing(a);
    expect(req.to_user_id).toBe(b.id);
    const incoming = await b.c.rpc('get_incoming_buddy_requests');
    expect(incoming.error).toBeNull();
    expect(JSON.stringify(incoming.data)).toContain(req.id);
    expect((await b.c.rpc('respond_buddy_request', { p_request_id: req.id, p_accept: false })).error).toBeNull();
    expect(await statusOf(req.id)).toBe('declined');

    expect((await a.c.rpc('send_buddy_request', { p_to_user_id: b.id })).error).toBeNull();
    const [again] = await outgoing(a);
    expect((await a.c.rpc('cancel_buddy_request', { p_request_id: again.id })).error).toBeNull();
    expect(await outgoing(a)).toEqual([]);
  });

  test('invite, accept, notify the sender, end', async () => {
    expect((await a.c.rpc('send_buddy_request', { p_to_user_id: b.id })).error).toBeNull();
    const [req] = await outgoing(a);
    expect((await b.c.rpc('respond_buddy_request', { p_request_id: req.id, p_accept: true })).error).toBeNull();
    expect(await statusOf(req.id)).toBe('accepted');
    const told = await service.from('notifications').select('data').eq('user_id', a.id).eq('type', 'buddy_request');
    expect(told.data!.map((n) => n.data.route)).toContain('/(student)/buddy-requests');
    const twice = await b.c.rpc('send_buddy_request', { p_to_user_id: a.id });
    expect(twice.error?.message).toBe('هذا الطالب رفيقك بالفعل');
    expect(JSON.stringify((await a.c.rpc('get_buddies_status')).data)).toContain(b.id);
    expect((await a.c.rpc('cancel_buddy', { p_buddy_id: b.id })).error).toBeNull();
    expect(await statusOf(req.id)).not.toBe('accepted');
  });

  test('cross-gender invitations are still refused by the function', async () => {
    const r = await a.c.rpc('send_buddy_request', { p_to_user_id: woman.id });
    expect(r.error?.message).toBe('لا يمكن إرسال هذه الدعوة');
  });
});
