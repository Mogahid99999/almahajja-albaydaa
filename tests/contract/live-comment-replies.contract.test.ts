/**
 * Contract tests for 0184 «الرد على التعليقات» (owner 2026-12-14): Facebook-style
 * replies under a live comment, one level deep, against the live STAGING project
 * (SQL + the deployed live-control).
 *
 *   - a reply is stored under its comment (`parent`);
 *   - a reply to a reply is stored under the TOP comment (never two levels);
 *   - a parent from another session, or a deleted one → 409 invalid_target;
 *   - replies follow every comment rule (closed comments, rate limit);
 *   - deleting a comment removes its replies from every read;
 *   - a reply can't be pinned (invalid_target);
 *   - the old 5-argument live_post_comment still works (apps without this release).
 *
 * Fixtures (all «تجربة», deleted in afterAll): one section, TWO live sessions
 * (the second ended, only to own a foreign comment), throwaway students.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.STAGING_EXPO_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.STAGING_EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey =
  process.env.STAGING_SUPABASE_SECRET_KEY || process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const STAFF_PASSWORD = '12345678';

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const newClient = (): SupabaseClient => createClient(url, anonKey, opts);
const service: SupabaseClient = createClient(url, serviceKey, opts);

const ts = Date.now();
const userIds: string[] = [];
let sectionId = '';
let sessionId = '';
let otherSessionId = '';
let roomPrefix = 'stg_';

let a: SupabaseClient;
let b: SupabaseClient;
let c: SupabaseClient;
let d: SupabaseClient;
let sheikh: SupabaseClient;
let aId = '';
let bId = '';
let cId = '';
let dId = '';
let sheikhId = '';

async function signIn(email: string, password: string): Promise<SupabaseClient> {
  const cl = newClient();
  const { error } = await cl.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return cl;
}

async function throwaway(label: string): Promise<[SupabaseClient, string]> {
  const email = `tajriba-replies-${label}-${ts}@example.com`;
  const password = `Tajriba-${ts}-pw`;
  const name = `تجربة ردود ${label} ${ts}`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (error || !data.user) throw error ?? new Error('throwaway user not created');
  userIds.push(data.user.id);
  const upd = await service.from('profiles').update({ gender: 'male', display_name: name }).eq('id', data.user.id);
  if (upd.error) throw upd.error;
  return [await signIn(email, password), data.user.id];
}

function code6() {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}
function hex12() {
  return Array.from({ length: 12 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

async function newSession(status: 'live' | 'ended'): Promise<string> {
  const { data, error } = await service
    .from('live_sessions')
    .insert({
      section_id: sectionId,
      title: `تجربة مجلس الردود ${ts}`,
      status,
      host_user_id: sheikhId,
      notify_all: false,
      room_name: roomPrefix + hex12(),
      share_code: code6(),
      started_at: new Date().toISOString(),
      ...(status === 'ended' ? { ended_at: new Date().toISOString() } : {}),
    })
    .select('id')
    .single();
  if (error || !data) throw error ?? new Error('fixture session not created');
  return data.id;
}

async function addParticipant(session: string, userId: string, role: string) {
  const { data: identity, error } = await service.rpc('live_identity', { p_session: session, p_user: userId });
  if (error) throw error;
  const ins = await service.from('live_participants').upsert(
    { session_id: session, user_id: userId, identity, gender: 'm', hidden_name: false, role, left_at: null },
    { onConflict: 'session_id,user_id' },
  );
  if (ins.error) throw ins.error;
}

async function control(cl: SupabaseClient, body: Record<string, unknown>) {
  const { data } = await cl.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('live-control: the client has no session');
  const res = await fetch(`${url}/functions/v1/live-control`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let parsed: Record<string, any> | null = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  return { status: res.status, body: parsed };
}

const post = (cl: SupabaseClient, text: string, parentId?: string) =>
  control(cl, { action: 'comment', sessionId, kind: 'comment', text, anonymous: false, ...(parentId ? { parentId } : {}) });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RATE_WAIT = 10_500;

let c1 = '';
let r1 = '';

beforeAll(async () => {
  if (!serviceKey) throw new Error('replies contract tests need SUPABASE_SECRET_KEY in .env.staging.local');
  const { data: active, error: aErr } = await service.from('live_sessions').select('id').in('status', ['green', 'live']);
  if (aErr) throw aErr;
  if (active!.length) throw new Error('a staging live session is green/live — rerun when it has ended');
  const cfg = await service.from('live_config').select('room_prefix').single();
  if (cfg.data?.room_prefix) roomPrefix = cfg.data.room_prefix;

  [a, aId] = await throwaway('a');
  [b, bId] = await throwaway('b');
  [c, cId] = await throwaway('c');
  [d, dId] = await throwaway('d');
  sheikh = await signIn('sheikh@gmail.com', STAFF_PASSWORD);
  sheikhId = (await sheikh.auth.getUser()).data.user!.id;

  const { data: sec, error: sErr } = await service
    .from('sections')
    .insert({ title: `تجربة قسم الردود ${ts}`, visibility: 'all' })
    .select('id')
    .single();
  if (sErr || !sec) throw sErr ?? new Error('fixture section not created');
  sectionId = sec.id;

  otherSessionId = await newSession('ended');
  sessionId = await newSession('live');
  await addParticipant(sessionId, sheikhId, 'host');
  for (const id of [aId, bId, cId, dId]) await addParticipant(sessionId, id, 'listener');
}, 90_000);

afterAll(async () => {
  for (const id of [sessionId, otherSessionId].filter(Boolean)) {
    await service.from('live_sessions').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', id).in('status', ['green', 'live']);
    await service.from('live_sessions').delete().eq('id', id);
  }
  if (sectionId) await service.from('sections').delete().eq('id', sectionId);
  for (const id of userIds) await service.auth.admin.deleteUser(id);
}, 60_000);

test('a reply is stored under its comment and broadcast with `parent`', async () => {
  const top = await post(a, 'تجربة تعليق أصلي');
  expect(top.status).toBe(200);
  c1 = top.body!.comment.id;
  expect(top.body!.comment.parent ?? null).toBeNull();

  const rep = await post(b, 'تجربة رد أول', c1);
  expect(rep.status).toBe(200);
  r1 = rep.body!.comment.id;
  expect(rep.body!.comment.parent).toBe(c1);

  const { data, error } = await a.rpc('get_live_comments', { p_session: sessionId });
  expect(error).toBeNull();
  const row = (data as any[]).find((x) => x.id === r1);
  expect(row.parent).toBe(c1);
});

test('a reply to a reply is stored under the top comment', async () => {
  const rep = await post(c, 'تجربة رد على الرد', r1);
  expect(rep.status).toBe(200);
  expect(rep.body!.comment.parent).toBe(c1);
});

test('the same person may reply more than once (rate limit still applies)', async () => {
  await sleep(RATE_WAIT);
  const first = await post(b, 'تجربة رد ثانٍ', c1);
  expect(first.status).toBe(200);
  const again = await post(b, 'تجربة رد ثالث سريع', c1);
  expect(again.status).toBe(429);
  await sleep(RATE_WAIT);
  const later = await post(b, 'تجربة رد ثالث', c1);
  expect(later.status).toBe(200);
  expect(later.body!.comment.parent).toBe(c1);
}, 90_000);

test('a parent from another session is refused: 409 invalid_target', async () => {
  const { data: foreign, error } = await service
    .from('live_comments')
    .insert({ session_id: otherSessionId, user_id: dId, kind: 'comment', body: 'تجربة تعليق مجلس آخر', show_name: false, gender: 'm' })
    .select('id')
    .single();
  expect(error).toBeNull();
  const rep = await post(d, 'تجربة رد على مجلس آخر', foreign!.id);
  expect(rep.status).toBe(409);
  expect(rep.body).toEqual({ error: 'invalid_target' });
});

test('a reply can not be pinned: 409 invalid_target', async () => {
  const pin = await control(sheikh, { action: 'comment_pin', sessionId, commentId: r1 });
  expect(pin.status).toBe(409);
  expect(pin.body).toEqual({ error: 'invalid_target' });
});

test('closed comments refuse replies too', async () => {
  const close = await control(sheikh, { action: 'comments_close', sessionId, closed: true });
  expect(close.status).toBe(200);
  let rep;
  try {
    rep = await post(d, 'تجربة رد والتعليقات مغلقة', c1);
  } finally {
    const open = await control(sheikh, { action: 'comments_close', sessionId, closed: false });
    expect(open.status).toBe(200);
  }
  expect(rep.status).toBe(409);
  expect(rep.body).toEqual({ error: 'comments_closed' });
}, 30_000);

test('deleting a comment removes its replies from every read', async () => {
  const del = await control(a, { action: 'comment_delete', sessionId, commentId: c1 });
  expect(del.status).toBe(200);
  const { data } = await d.rpc('get_live_comments', { p_session: sessionId });
  const ids = (data as any[]).map((x) => x.id);
  expect(ids).not.toContain(c1);
  expect(ids).not.toContain(r1);
  expect((data as any[]).some((x) => x.parent === c1)).toBe(false);
});

test('a deleted comment can not be replied to: 409 invalid_target', async () => {
  await sleep(RATE_WAIT);
  const rep = await post(c, 'تجربة رد على محذوف', c1);
  expect(rep.status).toBe(409);
  expect(rep.body).toEqual({ error: 'invalid_target' });
}, 30_000);

test('old apps: the 5-argument live_post_comment still works', async () => {
  await sleep(RATE_WAIT);
  const { data, error } = await service.rpc('live_post_comment', {
    p_session: sessionId,
    p_user: aId,
    p_kind: 'comment',
    p_body: 'تجربة تعليق من تطبيق قديم',
    p_anonymous: false,
  });
  expect(error).toBeNull();
  expect((data as any).parent ?? null).toBeNull();
}, 30_000);

test('a reply that slipped in after its comment was deleted is never read (the I7 regression)', async () => {
  // The race: the reply commits while its comment's delete is committing — the
  // delete trigger can't see it. Simulate the outcome directly.
  const { data: top } = await service
    .from('live_comments')
    .insert({ session_id: sessionId, user_id: dId, kind: 'comment', body: 'تجربة أصل محذوف', show_name: false, gender: 'm', deleted_at: new Date().toISOString() })
    .select('id')
    .single();
  const { data: orphan } = await service
    .from('live_comments')
    .insert({ session_id: sessionId, user_id: dId, kind: 'comment', body: 'تجربة رد يتيم', show_name: false, gender: 'm', parent_id: top!.id })
    .select('id')
    .single();
  const { data } = await d.rpc('get_live_comments', { p_session: sessionId });
  expect((data as any[]).map((x) => x.id)).not.toContain(orphan!.id);
});
