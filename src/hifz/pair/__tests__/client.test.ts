/** The live recitation on one phone: the coordinator's words, the room, and the end. */
import { Alert, AppState } from 'react-native';

import * as M from '../model';

const mockNotes = new Map<string, string>();
const mockSay = jest.fn();
jest.mock('@/hifz/store', () => ({
  keepNote: async (k: string, v: string) => void mockNotes.set(k, v),
  readNote: async (k: string) => mockNotes.get(k) ?? null,
  say: (...a: unknown[]) => mockSay(...a),
  useHifz: { getState: () => ({ uid: 'u1' }) },
}));
jest.mock('@/hifz/social', () => {
  const { create } = jest.requireActual('zustand');
  return { refreshSocial: jest.fn(async () => {}), useSocial: create(() => ({ snap: null })) };
});
jest.mock('@/api/hifz', () => ({ HifzRefused: class extends Error {} }));
jest.mock('@/api/hifzPair', () => ({ pairAsk: jest.fn(), pairTicket: jest.fn(), pairNo: jest.fn(async () => ({})), pairOff: jest.fn(async () => ({})), pairFinish: jest.fn(async () => ({})) }));
jest.mock('@/hifz/pair/voice', () => ({ enter: jest.fn(async () => {}), leave: jest.fn(async () => {}), mic: jest.fn(async () => {}), tell: jest.fn(), quality: jest.fn(async () => null) }));
jest.mock('@/lib/liveClient', () => ({ requestMicPermission: async () => {} }));
jest.mock('@/lib/connectivity', () => ({ onReconnect: () => () => {} }));
jest.mock('@/mushaf/text', () => ({ loadQuranText: async () => ['نص'] }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../../../modules/live-foreground', () => ({ backgroundTimers: null, startLiveForeground: jest.fn(), stopLiveForeground: jest.fn(), onLiveForegroundLeave: () => () => {} }));

/* eslint-disable import/first */
import { pairAsk, pairFinish, pairTicket } from '@/api/hifzPair';
import { askFor } from '@/lib/audioOwner';
import { useSocial } from '@/hifz/social';
import * as voice from '@/hifz/pair/voice';
import { ask, accept, leaveLive, mark, startPair, stopPair, usePair } from '../client';
/* eslint-enable import/first */

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(x: string) {
    this.sent.push(JSON.parse(x));
  }
  close() {
    this.readyState = 3;
  }
  up() {
    this.readyState = 1;
    this.onopen?.();
  }
  say(m: object) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}
const last = () => FakeSocket.all[FakeSocket.all.length - 1];
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const told = () => (voice.tell as jest.Mock).mock.calls.map(([raw]) => JSON.parse(raw as string));
const sink = () => (voice.enter as jest.Mock).mock.calls[0][3] as voice.VoiceSink;
const MATE = { c: 'c1', id: 'p2', name: 'عمر الفاروق', ward: 0, days: 0, rem: 0, msg: 0 };

beforeEach(async () => {
  jest.clearAllMocks();
  mockNotes.clear();
  FakeSocket.all = [];
  (global as unknown as { WebSocket: unknown }).WebSocket = FakeSocket;
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  useSocial.setState({ snap: { mate: MATE, pair: null } as never });
  await startPair('u1');
});
afterEach(() => stopPair());

/** Asked, then the turn came and the room opened: both are in it. */
async function live() {
  (pairAsk as jest.Mock).mockResolvedValue({ id: 'x', ticket: 'T1', ws: 'wss://pair/ws' });
  expect(await ask(true, [8, 14])).toBe(true);
  const id = usePair.getState().now!.id;
  last().up();
  expect(last().sent[0]).toEqual({ t: 'hello', note: 'T1' });
  last().say({ t: 'hi', id, resume: 'R1' });
  last().say({ t: 'st', id, st: 'queue', why: 'busy', pos: 2, mate: true, told: false, msg: '' });
  expect(usePair.getState().line?.pos).toBe(2);
  last().say({ t: 'call', id });
  await flush();
  expect(last().sent).toContainEqual({ t: 'yes' });
  last().say({ t: 'go', id, url: 'wss://live', token: 'K', left: 45 * 60_000, bitrate: 32000 });
  await flush();
  expect(voice.enter).toHaveBeenCalledWith('wss://live', 'K', 32000, expect.anything());
  expect(usePair.getState().phase).toBe('live');
  sink().room('in');
  sink().mate(true);
  await flush();
  return id;
}

test('asked, waited in line, called, met: the two greet and mark, and the end leaves a summary', async () => {
  const id = await live();
  // My greeting carries what I recite.
  const hi = told().find((m) => m.t === 'hi');
  expect(hi.s.seg.a).toEqual([8, 14]);
  // His greeting brings his own passage.
  const his = M.begin('a', { a: [8, 14], b: [15, 20] });
  sink().msg(M.pack({ t: 'hi', fp: '', s: M.hiOf(his) }));
  await flush();
  expect(usePair.getState().now?.met).toBe(true);
  expect(usePair.getState().now?.s?.seg.b).toEqual([15, 20]);
  // He marks where I stumbled.
  sink().msg(M.pack({ t: 'marks', L: [{ id: 'm1', turn: 0, g: 10, by: 'b', n: 1 }] }));
  await flush();
  expect(M.seen(usePair.getState().now!.s!)).toHaveLength(1);
  // The coordinator ends it, with the receipt the server counts.
  last().say({ t: 'end', id, why: 'time', me: false, sec: 2700, receipt: 'RC', msg: '' });
  await flush();
  expect(usePair.getState().phase).toBe('none');
  const sum = usePair.getState().sum!;
  expect(sum).toMatchObject({ id, sec: 2700, why: 'time', name: 'عمر الفاروق' });
  expect(sum.marks).toEqual([expect.objectContaining({ g: 10, by: 'him' })]);
  expect(JSON.parse(mockNotes.get('pair_sum')!).id).toBe(id);
  expect(pairFinish).toHaveBeenCalledWith('RC');
  expect(voice.leave).toHaveBeenCalled();
});

test('a mark I make reaches him at once', async () => {
  await live();
  sink().msg(M.pack({ t: 'hi', fp: '', s: M.hiOf(M.begin('a', { a: [8, 14], b: [15, 20] })) }));
  await flush();
  (voice.tell as jest.Mock).mockClear();
  mark({ g: 9, i: 2 });
  expect(told()).toEqual([{ v: 1, t: 'marks', L: [expect.objectContaining({ g: 9, i: 2, by: 'a' })] }]);
});

test('ended before meeting: said, and no summary', async () => {
  (pairAsk as jest.Mock).mockResolvedValue({ id: 'x', ticket: 'T1', ws: 'wss://pair/ws' });
  await ask(false, [1, 7]);
  const id = usePair.getState().now!.id;
  last().up();
  last().say({ t: 'end', id, why: 'declined', me: false, sec: 0, receipt: '', msg: '' });
  await flush();
  expect(usePair.getState()).toMatchObject({ phase: 'none', sum: null, now: null });
  expect(mockSay).toHaveBeenCalledWith('اعتذر رفيقك الآن. اقترح موعدًا إن شئت.');
});

test('both asked at once: told to accept his', async () => {
  (pairAsk as jest.Mock).mockResolvedValue({ why: 'his' });
  expect(await ask(true, [1, 7])).toBe(false);
  expect(usePair.getState().phase).toBe('none');
  expect(mockSay).toHaveBeenCalledWith('طلب رفيقك التسميع في اللحظة نفسها. اقبله لتبدآ.');
});

test('accepting his request: the side and the order follow his', async () => {
  useSocial.setState({ snap: { mate: MATE, pair: { id: 'P1', mine: false, first: true, st: 'ask', left: 300 } } as never });
  (pairTicket as jest.Mock).mockResolvedValue({ id: 'P1', ticket: 'TB', ws: 'wss://pair/ws' });
  expect(await accept([1, 7])).toBe(true);
  expect(pairTicket).toHaveBeenCalledWith('yes', 'P1');
  expect(usePair.getState().now).toMatchObject({ id: 'P1', side: 'b', first: false });
});

test('a note refused by the coordinator: another is asked for, and the line goes on', async () => {
  (pairAsk as jest.Mock).mockResolvedValue({ id: 'x', ticket: 'T1', ws: 'wss://pair/ws' });
  await ask(true, [1, 7]);
  const id = usePair.getState().now!.id;
  (pairTicket as jest.Mock).mockResolvedValue({ id, ticket: 'T2', ws: 'wss://pair/ws' });
  last().onclose!({ code: 4003 });
  await flush();
  expect(pairTicket).toHaveBeenCalledWith('again', id);
  last().up();
  expect(last().sent[0]).toEqual({ t: 'hello', note: 'T2' });
});

test('after a restart the place is taken again with the resume note', async () => {
  await live();
  const kept = mockNotes.get('pair')!;
  stopPair();
  mockNotes.set('pair', kept);
  FakeSocket.all = [];
  await startPair('u1');
  expect(usePair.getState().phase).toBe('wait');
  last().up();
  expect(last().sent[0]).toEqual({ t: 'hello', note: 'R1' });
});

test('a lecture during a session asks first; refused, the session goes on', async () => {
  await live();
  const alert = jest.spyOn(Alert, 'alert');
  alert.mockImplementationOnce((_t, _m, b) => b![0].onPress!());
  await expect(askFor('lecture')).resolves.toBe(false);
  expect(usePair.getState().phase).toBe('live');
  alert.mockImplementationOnce((_t, _m, b) => b![1].onPress!());
  await expect(askFor('lecture')).resolves.toBe(true);
  alert.mockRestore();
});

test('leaving: «bye» to the coordinator, and its receipt is waited for briefly', async () => {
  const id = await live();
  sink().msg(M.pack({ t: 'hi', fp: '', s: M.hiOf(M.begin('a', { a: [8, 14], b: [15, 20] })) }));
  await flush();
  const done = leaveLive();
  expect(last().sent).toContainEqual({ t: 'bye' });
  last().say({ t: 'end', id, why: 'left', me: true, sec: 600, receipt: 'R9', msg: '' });
  await done;
  expect(usePair.getState().sum).toMatchObject({ why: 'left', me: true, sec: 600 });
});

test('left before meeting: said plainly, not as a failure', async () => {
  const id = await live();
  last().say({ t: 'end', id, why: 'left', me: true, sec: 0, receipt: '', msg: '' });
  await flush();
  expect(usePair.getState().sum).toBeNull();
  expect(mockSay).toHaveBeenCalledWith('أنهيت الجلسة');
});

