/**
 * 0188 on STAGING, with the app's own code on the phones' side: real SQLite
 * files, the real function. Two phones of one student, a guest, and a stranger.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { applyReply, syncFacts, takeBatch, type Batch, type Reply } from '@/hifz/db/sync';
import { commit, readDocs, readEvents, type Change, type DocKind } from '@/hifz/db/store';
import type { Db } from '@/hifz/db/types';
import { newId, type HifzEvent } from '@/hifz/engine/events';
import { fold } from '@/hifz/engine/fold';
import { setupOf } from '@/hifz/db/store';
import { nodeDb } from '@/hifz/testing/nodeDb';

const url = process.env.STAGING_EXPO_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.STAGING_EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.STAGING_SUPABASE_SECRET_KEY || process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service: SupabaseClient = createClient(url, serviceKey, opts);
const run = Date.now();
const password = `Tajriba-${run}-pw`;
const made: string[] = [];
let flag: string | undefined;

async function person(tag: string) {
  const email = `hifz-sync-${tag}-${run}@example.com`;
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  const c = createClient(url, anonKey, opts);
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { c, uid: data.user.id };
}
type Person = Awaited<ReturnType<typeof person>>;

/** A phone: its own file, and a clock that may be wrong. */
class Phone {
  constructor(readonly who: Person, readonly db: Db, public ahead = 0) {}
  static make = async (who: Person, ahead = 0) => new Phone(who, await nodeDb(), ahead);
  now = () => Date.now() + this.ahead;
  do = (c: Change) => commit(this.db, c, this.now());
  async call(b: Batch): Promise<Reply> {
    const { data, error } = await this.who.c.rpc('hifz_sync', { p: { uid: this.who.uid, ...b } });
    if (error) throw error;
    return data as Reply;
  }
  async sync(cut?: 'before' | 'after') {
    for (let more = true, n = 0; more && n < 20; n++) {
      const b = await takeBatch(this.db, this.now());
      if (cut === 'before') return;
      const r = await this.call(b);
      if (cut === 'after') return;
      await applyReply(this.db, b, r, this.now());
      more = r.more || r.reset || (await syncFacts(this.db)).pending > 0;
    }
  }
  note = async (g: number) => ((await readDocs(this.db)).find((d) => d.kind === 'note' && d.key === String(g))?.body as { n: string } | null | undefined)?.n;
  write = (g: number, n: string) => this.do({ docs: [{ kind: 'note', key: String(g), body: { t: '', n, d: 1 } }] });
  events = async () => (await readEvents(this.db)).filter((e) => !e.deleted).sort((a, b) => (a.id < b.id ? -1 : 1));
  state = async () => JSON.stringify(fold(await readEvents(this.db), setupOf(await readDocs(this.db))).ranges);
  copies = () => this.db.all<{ what: string; key: string; body: string }>('select what, key, body from conflicts');
}
const today = Math.floor(Date.now() / 864e5);
const done = (over: Partial<HifzEvent> = {}): HifzEvent => ({ id: newId(), day: today, kind: 'new', nw: [[5672, 5676]], self: 2, rp: 5, dur: 300, src: 'new', edited_at: 0, ...over });
const rowsOf = async (uid: string) => {
  const { data } = await service.from('hifz_users').select('u, rev').eq('user_id', uid).single();
  return { ...data!, events: (await service.from('hifz_events').select('*').eq('u', data!.u)).data!, docs: (await service.from('hifz_docs').select('*').eq('u', data!.u)).data! };
};

let me: Person;
beforeAll(async () => {
  flag = (await service.from('app_config').select('value').eq('key', 'hifz_enabled').single()).data?.value;
  await service.from('app_config').upsert({ key: 'hifz_enabled', value: 'all' });
  me = await person('me');
}, 60000);
afterAll(async () => {
  if (flag) await service.from('app_config').upsert({ key: 'hifz_enabled', value: flag });
  for (const id of made) await service.auth.admin.deleteUser(id);
}, 60000);

test('two phones: what each did alone is on both, and both work out the same state', async () => {
  const [a, b] = [await Phone.make(me), await Phone.make(me)];
  await a.do({ events: [done(), done({ kind: 'review', nw: undefined, ks: [[0, 6], [7, 20]], note: 'ملاحظة', self: 0 })] });
  await a.do({ events: [done({ kind: 'quiz', nw: undefined, quiz: [{ a: 54, b: 129, ty: 'dif', ok: true }] })] });
  await b.do({ events: [done({ kind: 'prior', nw: [[6000, 6235]], src: undefined })] });
  await a.sync();
  await b.sync();
  await a.sync();
  expect(await a.events()).toHaveLength(4);
  expect((await a.events()).map((e) => e.id)).toEqual((await b.events()).map((e) => e.id));
  expect(await a.state()).toBe(await b.state());
  const q = (await b.events()).find((e) => e.kind === 'quiz')!;
  expect(q.quiz).toEqual([{ a: 54, b: 129, ty: 'dif', ok: true }]);
  const r = (await b.events()).find((e) => e.kind === 'review')!;
  expect(r).toMatchObject({ day: today, ks: [[0, 20]], note: 'ملاحظة', self: 0, rp: 5, dur: 300, src: 'new' });
});

test('an exam of fifty questions: whole on the other phone, once, and nothing memorized changes', async () => {
  const who = await person('exam');
  const [a, b] = [await Phone.make(who), await Phone.make(who)];
  const q = Array.from({ length: 50 }, (_, i) => [1, 6000 + i, 10, 100, 2, i % 3, 3192320 + i, 3192320 - i - 1, 3000000 + i]);
  const e = done({ kind: 'quiz', nw: undefined, self: undefined, rp: undefined, src: undefined, dur: 1800, exam: { v: 1, m: 'ready', t: 'all1', n: 60, q, lim: 30, out: true } });
  await a.do({ events: [e] });
  const before = await a.state();
  await a.sync('after'); // it arrived; the phone was not told
  await a.do({ events: [e] }); // written again with its own id
  await a.sync();
  await b.sync();
  const L = (await b.events()).filter((x) => x.kind === 'quiz');
  expect(L).toHaveLength(1);
  expect([L[0].exam, L[0].dur]).toEqual([e.exam, 1800]);
  expect(await b.state()).toBe(before);
  expect((await rowsOf(who.uid)).events).toHaveLength(1);
});

test('cut before, during and after: nothing lost, nothing twice', async () => {
  const who = await person('cut');
  const a = await Phone.make(who);
  await a.do({ events: [done()] });
  await a.write(255, 'أولى');
  await a.sync('before');
  expect((await syncFacts(a.db)).pending).toBe(2);
  await a.sync('after'); // it arrived; the phone was not told
  await a.sync('after');
  expect((await syncFacts(a.db)).pending).toBe(2);
  await a.sync();
  const s = await rowsOf(who.uid);
  expect([s.events.length, s.docs.length, s.rev]).toEqual([1, 1, 2]);
  expect(await syncFacts(a.db)).toMatchObject({ pending: 0, refused: 0, rev: 2 });
  // Another phone changes it after the lost answer: the resent old one does not come back over it.
  const b = await Phone.make(who);
  await a.write(255, 'ثانية');
  await a.sync('after');
  await b.sync();
  await b.write(255, 'ثالثة');
  await b.sync();
  await a.sync();
  expect([await a.note(255), await b.note(255)]).toEqual(['ثالثة', 'ثالثة']);
});

test('made and deleted before sending is not sent; deleted after it is deleted everywhere', async () => {
  const who = await person('del');
  const [a, b] = [await Phone.make(who), await Phone.make(who)];
  const one = await a.do({ events: [done()] });
  await a.do(one.undo);
  await a.sync();
  expect((await rowsOf(who.uid)).events).toHaveLength(0);
  const two = await a.do({ events: [done()] });
  await a.sync();
  await b.sync();
  expect(await b.events()).toHaveLength(1);
  await a.do(two.undo);
  await a.sync();
  await b.sync();
  expect(await b.events()).toHaveLength(0);
});

test('the same note, session and plan on two phones: the last edit, whole; the other is kept aside', async () => {
  const who = await person('both');
  const [a, b] = [await Phone.make(who), await Phone.make(who)];
  const e = done();
  await a.do({ events: [e], docs: [{ kind: 'wird', key: 'main', body: { amt: 1, name: 'أ', wd: [0, 1] } }] });
  await a.sync();
  await b.sync();
  await a.write(255, 'من الأول');
  await a.do({ events: [{ ...e, self: 1 }], docs: [{ kind: 'wird', key: 'main', body: { amt: 2, name: 'أ', wd: [0, 1] } }] });
  await new Promise((r) => setTimeout(r, 1500));
  await b.write(255, 'من الثاني');
  await b.do({ events: [{ ...e, self: 3 }], docs: [{ kind: 'wird', key: 'main', body: { amt: 1, name: 'ب', wd: [5] } }] });
  await b.sync(); // the later one arrives first
  await a.sync();
  await b.sync();
  for (const p of [a, b]) {
    expect(await p.note(255)).toBe('من الثاني');
    expect((await p.events())[0].self).toBe(3);
    expect((await readDocs(p.db)).find((d) => d.kind === 'wird')?.body).toEqual({ amt: 1, name: 'ب', wd: [5] });
  }
  expect((await a.copies()).map((c) => c.what).sort()).toEqual(['event', 'note', 'wird']);
  expect(await b.copies()).toEqual([]);
});

test('taken out on one phone, reviewed on the other: it stays out, and the review stays in the log', async () => {
  const who = await person('out');
  const [a, b] = [await Phone.make(who), await Phone.make(who)];
  await a.do({ events: [done({ day: today - 3 })] });
  await a.sync();
  await b.sync();
  await b.do({ events: [done({ kind: 'review', nw: undefined, ks: [[5672, 5676]] })] });
  await a.do({ events: [done({ kind: 'remove', nw: undefined, rm: [[5672, 5676]] })] });
  await a.sync();
  await b.sync();
  await a.sync();
  expect([await a.state(), await b.state()]).toEqual(['[]', '[]']);
  expect((await b.events()).map((e) => e.kind).sort()).toEqual(['new', 'remove', 'review']);
});

test('a phone whose clock is a year ahead, or a day behind, does not win with an old edit', async () => {
  const who = await person('clock');
  const [a, b] = [await Phone.make(who, 365 * 864e5), await Phone.make(who)];
  await a.write(1, 'قديمة');
  await a.sync();
  await b.sync();
  await b.write(1, 'أحدث');
  await b.sync();
  await a.sync();
  expect(await a.note(1)).toBe('أحدث');
  // The clock is put right while something waits: it is held to now, not to next year.
  await a.write(2, 'قديمة');
  a.ahead = 0;
  await a.sync();
  await b.sync();
  await b.write(2, 'أحدث');
  await b.sync();
  await a.sync();
  expect(await a.note(2)).toBe('أحدث');
  // Behind: an edit made over what is known is still newer than it.
  a.ahead = -864e5;
  await a.write(2, 'الأخيرة');
  a.ahead = 0;
  await a.sync();
  await b.sync();
  expect(await b.note(2)).toBe('الأخيرة');
});

test('a day too far, a place outside the mushaf, text too long: refused one by one, the rest go through', async () => {
  const who = await person('bad');
  const a = await Phone.make(who);
  await a.do({ events: [done(), done({ day: today + 3 }), done({ nw: [[6230, 6236]] }), done({ nw: [[9, 3]] }), done({ note: 'ا'.repeat(1001) }), done({ kind: 'x' as never })] });
  await a.do({ docs: [{ kind: 'note', key: 'a b', body: 1 }, { kind: 'note', key: '3', body: { n: 'ا'.repeat(20000) } }] });
  await a.sync();
  expect(await syncFacts(a.db)).toMatchObject({ pending: 0, refused: 7 });
  expect((await rowsOf(who.uid)).events).toHaveLength(1);
  expect(await a.events()).toHaveLength(6); // all still on the phone
});

test('a hundred things a day at most; a thousand rows go and come in pages', async () => {
  const who = await person('many');
  const [a, b] = [await Phone.make(who), await Phone.make(who)];
  await a.do({ events: Array.from({ length: 103 }, () => done()) });
  await a.do({ events: Array.from({ length: 700 }, (_, i) => done({ day: today - 10 - (i % 50) })), docs: Array.from({ length: 250 }, (_, g) => ({ kind: 'note' as DocKind, key: String(g), body: { n: 'x' } })) });
  await a.sync();
  expect(await syncFacts(a.db)).toMatchObject({ pending: 0, refused: 3 });
  await b.sync();
  expect([(await b.events()).length, (await readDocs(b.db)).length]).toEqual([800, 250]);
  expect((await syncFacts(b.db)).rev).toBe((await syncFacts(a.db)).rev);
}, 90000);

test('what was done as a guest gives way to what the account already has', async () => {
  const who = await person('merge');
  const [old, fresh] = [await Phone.make(who), await Phone.make(who)];
  await old.write(255, 'في الحساب');
  await old.sync();
  await fresh.db.run("insert into docs (kind, key, body, edited_at, dirty) values ('note', '255', '{\"n\":\"ضيف\"}', 0, 1), ('note', '256', '{\"n\":\"ضيف\"}', 0, 1)");
  await fresh.sync();
  expect([await fresh.note(255), await fresh.note(256)]).toEqual(['في الحساب', 'ضيف']);
});

test('the server went back to a backup: the phone gives it everything again', async () => {
  const who = await person('backup');
  const [a, b] = [await Phone.make(who), await Phone.make(who)];
  await a.do({ events: [done()] });
  await a.sync();
  const then = await rowsOf(who.uid);
  await a.do({ events: [done()] });
  await a.write(255, 'بعد النسخة');
  await a.sync();
  await service.from('hifz_events').delete().eq('u', then.u).gt('rev', then.rev);
  await service.from('hifz_docs').delete().eq('u', then.u).gt('rev', then.rev);
  await service.from('hifz_users').update({ rev: then.rev }).eq('u', then.u);
  await a.sync();
  await b.sync();
  expect([(await b.events()).length, await b.note(255)]).toEqual([2, 'بعد النسخة']);
  expect([(await a.events()).length, await a.note(255)]).toEqual([2, 'بعد النسخة']);
});

test('nobody else: a guest, another account, no account, the module off, and the tables themselves', async () => {
  const other = await person('other');
  const empty = { rev: 0, events: [], docs: [] };
  const asMe = await other.c.rpc('hifz_sync', { p: { uid: me.uid, now: Date.now(), ...empty } });
  expect(asMe.error?.code).toBe('42501');
  const mine = (await rowsOf(me.uid)).events[0].id as string;
  const stranger = await Phone.make(other);
  await stranger.do({ events: [done({ id: mine, self: 1 })] }); // the same id is another row
  await stranger.sync();
  expect((await rowsOf(me.uid)).events.find((e) => e.id === mine)?.self).not.toBe(1);
  expect(await stranger.events()).toHaveLength(1);

  const guest = createClient(url, anonKey, opts);
  const g = await guest.auth.signInAnonymously();
  if (g.error) throw g.error;
  made.push(g.data.user!.id);
  expect((await guest.rpc('hifz_sync', { p: { uid: g.data.user!.id, now: Date.now(), ...empty } })).error?.code).toBe('42501');
  const anon = createClient(url, anonKey, opts);
  expect((await anon.rpc('hifz_sync', { p: { uid: me.uid, now: Date.now(), ...empty } })).error).not.toBeNull();
  for (const c of [anon, guest, me.c])
    for (const t of ['hifz_users', 'hifz_events', 'hifz_docs']) {
      expect((await c.from(t).select('*').limit(1)).error).not.toBeNull();
      expect((await c.from(t).delete().gte('rev', 0)).error).not.toBeNull();
    }
  for (const f of ['hifz_kinds', 'hifz_to_ranges', 'hifz_from_ranges']) expect((await me.c.rpc(f, f === 'hifz_kinds' ? {} : { p: null })).error).not.toBeNull();

  await service.from('app_config').upsert({ key: 'hifz_enabled', value: 'off' });
  const off = await me.c.rpc('hifz_sync', { p: { uid: me.uid, now: Date.now(), ...empty } });
  await service.from('app_config').upsert({ key: 'hifz_enabled', value: 'all' });
  expect(off.error?.code).toBe('42501');
});

test('app_open says how far the server is, only to whom it belongs; the account takes its rows with it', async () => {
  const who = await person('gone');
  expect((await who.c.rpc('app_open')).data.hifz).toEqual({ enabled: true, social: false, pair: false });
  const a = await Phone.make(who);
  await a.do({ events: [done()] });
  await a.sync();
  expect((await who.c.rpc('app_open')).data.hifz.rev).toBe(1);
  const { u } = await rowsOf(who.uid);
  await service.auth.admin.deleteUser(who.uid);
  expect((await service.from('hifz_events').select('id').eq('u', u)).data).toEqual([]);
  expect((await service.from('hifz_users').select('u').eq('u', u)).data).toEqual([]);
});
