/**
 * Contract tests for 0185 «بطاقة الاختبار في الرئيسية» (owner 2026-12-14: «وضع
 * الاختبار كبطاقة في الصفحة الرئيسية … يمكن الوصول للاختبار وفتحه مباشرة»),
 * against the STAGING project.
 *
 *   - quiz managers pin / unpin (admin_set_quiz_home_pinned); a student → forbidden;
 *   - get_home_quizzes returns only pinned + published + open quizzes of a section
 *     the viewer may see, newest pin first, at most 3;
 *   - each card says whether I finished it (my_status 'done' + my_percent).
 *
 * Fixtures («تجربة», removed in afterAll): one section, five quizzes inserted with
 * notify_on_publish = false (no fan-out), one throwaway student.
 */
import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.STAGING_EXPO_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.STAGING_EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey =
  process.env.STAGING_SUPABASE_SECRET_KEY || process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service: SupabaseClient = createClient(url, serviceKey, opts);

const ts = Date.now();
let sectionId = '';
let hiddenSectionId = '';
const quizIds: string[] = [];
let studentId = '';
let student: SupabaseClient;
let admin: SupabaseClient;

async function signIn(email: string, password: string): Promise<SupabaseClient> {
  const c = createClient(url, anonKey, opts);
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

async function quiz(over: Record<string, unknown> = {}, section = sectionId): Promise<string> {
  const id = randomUUID();
  const z = await service.from('quizzes').insert({
    id,
    section_id: section,
    title: `تجربة بطاقة ${quizIds.length + 1} ${ts}`,
    pass_score: 1,
    status: 'published',
    notify_on_publish: false,
    ...over,
  });
  if (z.error) throw z.error;
  quizIds.push(id);
  const q = await service.from('quiz_questions').insert({ id: randomUUID(), quiz_id: id, text: 'سؤال', points: 2, order: 1, kind: 'mcq' });
  if (q.error) throw q.error;
  return id;
}

const pin = (c: SupabaseClient, id: string, pinned: boolean) =>
  c.rpc('admin_set_quiz_home_pinned', { p_quiz: id, p_pinned: pinned });

const homeIds = async (c: SupabaseClient) => {
  const { data, error } = await c.rpc('get_home_quizzes');
  if (error) throw error;
  return (data as { quiz_id: string }[]).map((r) => r.quiz_id).filter((id) => quizIds.includes(id));
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  if (!serviceKey) throw new Error('needs SUPABASE_SECRET_KEY in .env.staging.local');
  const email = `tajriba-homequiz-${ts}@example.com`;
  const password = `Tajriba-${ts}-pw`;
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error('student not created');
  studentId = data.user.id;
  await service.from('profiles').update({ gender: 'male' }).eq('id', studentId);
  student = await signIn(email, password);
  admin = await signIn('admin@gmail.com', '12345678');

  const s1 = await service.from('sections').insert({ title: `تجربة قسم البطاقة ${ts}`, visibility: 'all' }).select('id').single();
  if (s1.error) throw s1.error;
  sectionId = s1.data.id;
  const s2 = await service.from('sections').insert({ title: `تجربة قسم للأخوات ${ts}`, visibility: 'female' }).select('id').single();
  if (s2.error) throw s2.error;
  hiddenSectionId = s2.data.id;
}, 60_000);

afterAll(async () => {
  if (quizIds.length) await service.from('quizzes').delete().in('id', quizIds);
  for (const id of [sectionId, hiddenSectionId].filter(Boolean)) await service.from('sections').delete().eq('id', id);
  if (studentId) await service.auth.admin.deleteUser(studentId);
}, 60_000);

test('a student can not pin: forbidden', async () => {
  const id = await quiz();
  const { error } = await pin(student, id, true);
  expect(error?.message).toMatch(/forbidden/);
});

test('only pinned, published, open quizzes the viewer may see — newest pin first, max 3', async () => {
  const open1 = await quiz();
  const open2 = await quiz();
  const open3 = await quiz();
  const open4 = await quiz();
  const closed = await quiz({ availability_mode: 'closed' });
  const draft = await quiz({ status: 'draft' });
  const sisters = await quiz({}, hiddenSectionId);
  const notPinned = await quiz();
  for (const id of [open1, closed, draft, sisters, open2, open3, open4]) {
    const { error } = await pin(admin, id, true);
    expect(error).toBeNull();
    await sleep(20);
  }
  const ids = await homeIds(student);
  expect(ids).toEqual([open4, open3, open2]);
  expect(ids).not.toContain(notPinned);

  // unpin → gone, the next one moves up
  expect((await pin(admin, open4, false)).error).toBeNull();
  expect(await homeIds(student)).toEqual([open3, open2, open1]);
  for (const id of [open1, open2, open3]) await pin(admin, id, false);
}, 60_000);

test('my_status «done» with my percentage after a submitted attempt', async () => {
  const id = await quiz();
  expect((await pin(admin, id, true)).error).toBeNull();
  let { data } = await student.rpc('get_home_quizzes');
  let row = (data as any[]).find((r) => r.quiz_id === id);
  expect(row).toMatchObject({ my_status: 'none', my_percent: null, question_count: 1, section_title: `تجربة قسم البطاقة ${ts}` });

  const a = await service.from('quiz_attempts').insert({ quiz_id: id, user_id: studentId, attempt_no: 1, submitted_at: new Date().toISOString(), score: 1, passed: true });
  expect(a.error).toBeNull();
  ({ data } = await student.rpc('get_home_quizzes'));
  row = (data as any[]).find((r) => r.quiz_id === id);
  expect(row).toMatchObject({ my_status: 'done', my_percent: 50 });
  await pin(admin, id, false);
}, 60_000);
