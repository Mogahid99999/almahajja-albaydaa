/** Contract tests for 0187, STAGING. Each run puts the flags back as it found them. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';


const url = process.env.STAGING_EXPO_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.STAGING_EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.STAGING_SUPABASE_SECRET_KEY || process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service: SupabaseClient = createClient(url, serviceKey, opts);
const KEYS = ['hifz_enabled', 'hifz_social_enabled', 'hifz_pair_enabled'];
const run = Date.now();
const password = `Tajriba-${run}-pw`;
const made: string[] = [];
let before: { key: string; value: string }[] = [];
let student: SupabaseClient;
let sheikh: SupabaseClient;

async function person(tag: string, role: string) {
  const email = `hifz-flags-${tag}-${run}@example.com`;
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  const p = await service.from('profiles').update({ role }).eq('id', data.user.id).select('role').single();
  expect(p.data?.role).toBe(role);
  const c = createClient(url, anonKey, opts);
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return c;
}

async function set(enabled: string, social = 'off', pair = 'off') {
  const values = [enabled, social, pair];
  const { error } = await service.from('app_config').upsert(KEYS.map((key, i) => ({ key, value: values[i] })));
  if (error) throw error;
}

const flags = async (c: SupabaseClient) => {
  const { data, error } = await c.rpc('app_open');
  if (error) throw error;
  return data.hifz;
};

beforeAll(async () => {
  before = (await service.from('app_config').select('key, value').in('key', KEYS)).data!;
  student = await person('student', 'student');
  sheikh = await person('sheikh', 'sheikh');
}, 60000);

afterAll(async () => {
  if (before.length) await service.from('app_config').upsert(before);
  for (const id of made) await service.auth.admin.deleteUser(id);
}, 60000);

const OFF = { enabled: false, social: false, pair: false };

test('off, missing or unknown values hide everything from everyone', async () => {
  await set('off', 'all', 'all');
  expect(await flags(sheikh)).toEqual(OFF);
  await set('yes', 'all', 'all');
  expect(await flags(sheikh)).toEqual(OFF);
  await service.from('app_config').delete().in('key', KEYS);
  expect(await flags(sheikh)).toEqual(OFF);
});

test('staff first, then all; social and pair follow their own flag', async () => {
  await set('staff', 'staff');
  expect(await flags(sheikh)).toEqual({ enabled: true, social: true, pair: false });
  expect(await flags(student)).toEqual(OFF);
  await set('all', 'staff', 'all');
  expect(await flags(student)).toEqual({ enabled: true, social: false, pair: true });
});

test('a student cannot change a flag, and anon cannot read them', async () => {
  await set('off');
  await student.rpc('set_app_config', { p_key: 'hifz_enabled', p_value: 'all' });
  await student.from('app_config').update({ value: 'all' }).eq('key', 'hifz_enabled');
  expect(await flags(student)).toEqual(OFF);
  const anon = createClient(url, anonKey, opts);
  expect((await anon.rpc('hifz_open')).error).not.toBeNull();
  expect((await anon.rpc('hifz_flag_for_caller', { p_key: 'hifz_enabled' })).error).not.toBeNull();
});
