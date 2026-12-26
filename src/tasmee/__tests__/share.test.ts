/** Improvement reports go only from who agreed, or pressed «أرسل البلاغ»; without sound, name or account. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { sendTasmeeShare } from '@/api/tasmeeAi';

import { OWN, resetRemote } from '../remote';
import { answerShare, canComplain, closedShare, complain, flushShare, loadShare, pack, resetShare, shareCrash, shareFail, shareTake, spell, useShare } from '../share';

jest.mock('@/api/tasmeeAi', () => ({ sendTasmeeShare: jest.fn(), getTasmeeRemote: jest.fn() }));
const mockDisk = new Map<string, string>();
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...p: (string | { uri: string })[]) { this.uri = p.map((x) => (typeof x === 'string' ? x : x.uri)).join('/'); }
    get name() { return this.uri.slice(this.uri.lastIndexOf('/') + 1); }
    get exists() { return mockDisk.has(this.uri); }
    create() { mockDisk.set(this.uri, ''); }
    write(t: string) { mockDisk.set(this.uri, t); }
    delete() { mockDisk.delete(this.uri); }
    async text() { return mockDisk.get(this.uri)!; }
  }
  class Directory {
    uri: string;
    exists = true;
    constructor(...p: string[]) { this.uri = p.join('/'); }
    create() {}
    list() { return [...mockDisk.keys()].filter((k) => k.startsWith(this.uri)).map((k) => new File(k)); }
  }
  return { File, Directory, Paths: { document: 'file:///d' } };
});
const send = sendTasmeeShare as jest.Mock;
const sent = () => send.mock.calls.map(([r]) => r);
const FACTS = { a: 0, b: 6, ayat: 7, words: 29, stops: 1, late: 210.4, x: { v: 1, t: [1, 2, 3] } };
const AT = { g: 3, w: 0, word: 'مَٰلِكِ', heard: 'مَلِكِ' };

beforeEach(async () => {
  resetShare();
  mockDisk.clear();
  await AsyncStorage.clear();
  resetRemote({ ...OWN, id: 4, on: true, ask: true, collect: true });
  send.mockReset().mockResolvedValue(true);
});

it('nothing leaves the phone before he agrees, after he refuses, or when the administration takes no reports', async () => {
  await shareTake(FACTS, [AT]);
  await answerShare(false);
  await shareTake(FACTS, [AT]);
  await shareFail(0, 6, 'x');
  await answerShare(true);
  resetRemote({ ...OWN, on: true, collect: false });
  await shareTake(FACTS, [AT]);
  expect(canComplain()).toBe(false);
  expect(send).not.toHaveBeenCalled();
  expect(mockDisk.size).toBe(0);
});

it('who agreed: the take, and a complaint for each stop he said was wrong — by a random number, not an account', async () => {
  await answerShare(true);
  await shareTake(FACTS, [AT]);
  const [t, c] = sent();
  expect(t).toMatchObject({ kind: 1, a: 0, b: 6, ayat: 7, words: 29, stops: 1, late: 210, cfg: 4, x: FACTS.x });
  expect(c).toMatchObject({ kind: 2, why: 'right', g: 3, w: 0, word: 'مَٰلِكِ', x: { heard: 'مَلِكِ', take: t.cid } });
  // What a report may hold: anything new has to be thought about, and said to the student.
  expect(Object.keys(c).sort()).toEqual(['a', 'app', 'ayat', 'b', 'cfg', 'cid', 'day', 'g', 'inst', 'kind', 'late', 'model', 'os', 'ram', 'stops', 'w', 'why', 'word', 'words', 'x']);
  expect(t.inst).toBe(c.inst);
  expect(t.inst).toMatch(/^[0-9a-f-]{36}$/);
  resetShare();
  await loadShare();
  expect(useShare.getState()).toMatchObject({ answer: 'yes', inst: t.inst });
});

it('one complaint goes from who does not share, with what was heard in that take', async () => {
  await answerShare(false);
  await shareTake(FACTS);
  expect(canComplain()).toBe(true);
  await complain({ why: 'missed', text: ' تركت كلمة ' });
  expect(sent()).toHaveLength(1);
  expect(sent()[0]).toMatchObject({ kind: 2, why: 'missed', x: { said: 'تركت كلمة', of: FACTS.x } });
});

it('offline it waits; withdrawn meanwhile, the takes are forgotten and his complaint still goes', async () => {
  await answerShare(true);
  send.mockRejectedValue(new Error('Network request failed'));
  await shareTake(FACTS);
  await complain({ why: 'other', text: 'س' });
  expect(mockDisk.size).toBe(2);
  await answerShare(false);
  expect(mockDisk.size).toBe(1);
  send.mockReset().mockResolvedValue(true);
  await flushShare();
  expect(sent().map((r) => r.kind)).toEqual([2]);
  expect(mockDisk.size).toBe(0);
});

it('one the server refuses does not hold back the others', async () => {
  await answerShare(true);
  send.mockRejectedValueOnce({ code: '22P02', message: 'bad' });
  await shareTake(FACTS, [AT]);
  expect(sent()).toHaveLength(2);
  expect(mockDisk.size).toBe(1);
});

it('a report too long goes without its sounds', async () => {
  await answerShare(true);
  await shareTake({ ...FACTS, x: { v: 1, t: Array.from({ length: 40_000 }, () => 1234) } });
  expect(sent()[0].x).toEqual({ v: 1, cut: true });
});

it('counts the times it was closed without an answer', async () => {
  await closedShare();
  await closedShare();
  resetShare();
  await loadShare();
  expect(useShare.getState()).toMatchObject({ answer: null, seen: 2 });
});

it('writes sounds as letters with their vowels, and times as steps', () => {
  expect(spell(['م', 'aa', 'ل', 'i', 'ں'])).toBe('مَالِن');
  expect(pack([{ id: 5, firstMs: 100, lastMs: 140 }, { id: 6, firstMs: 180, lastMs: 200 }])).toEqual([5, 100, 40, 6, 80, 20]);
});

it('a failure of the app goes only from who agreed, and is kept on the phone until it can be sent', async () => {
  await loadShare();
  shareCrash(7, 292, { said: 'x' });
  await answerShare(false);
  shareCrash(7, 292, { said: 'x' });
  expect(mockDisk.size).toBe(0);
  await answerShare(true);
  shareCrash(7, 292, { said: 'x', stack: 'at follow' });
  expect(mockDisk.size).toBe(1);
  expect(send).not.toHaveBeenCalled();
  await flushShare();
  expect(sent()[0]).toMatchObject({ kind: 3, why: 'crash', a: 7, b: 292, x: { said: 'x', stack: 'at follow' } });
  expect(mockDisk.size).toBe(0);
});
