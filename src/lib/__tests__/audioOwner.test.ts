import { audioInTheWayOf, registerAudioOwner, STOP_TIMEOUT_MS, takeAudio, type AudioOwnerKind } from '../audioOwner';

const undo: (() => void)[] = [];
function owner(kind: AudioOwnerKind, active = true, stop: () => void | Promise<void> = () => {}) {
  const fn = jest.fn(stop);
  undo.push(registerAudioOwner(kind, { isActive: () => active, stop: fn }));
  return fn;
}
afterEach(() => undo.splice(0).forEach((u) => u()));

test.each<[AudioOwnerKind, AudioOwnerKind[]]>([
  ['recitation', ['lecture', 'live', 'voice', 'recording', 'pair']],
  ['recording', ['lecture', 'live', 'voice', 'recitation', 'pair']],
  ['pair', ['lecture', 'live', 'voice', 'recitation', 'recording']],
  // Lectures, the live and voice notes keep their own arrangement.
  ['lecture', ['recitation', 'recording', 'pair']],
  ['live', ['recitation', 'recording', 'pair']],
  ['voice', ['recitation', 'recording', 'pair']],
])('%s stops only what is in its way', (kind, expected) => {
  const all: AudioOwnerKind[] = ['lecture', 'live', 'voice', 'recitation', 'recording', 'pair'];
  const stops = new Map(all.map((k) => [k, owner(k)]));
  expect(audioInTheWayOf(kind).sort()).toEqual([...expected].sort());
  takeAudio(kind);
  expect(all.filter((k) => stops.get(k)!.mock.calls.length === 1).sort()).toEqual([...expected].sort());
});

test('an idle owner is left alone, and there is nothing to wait for', () => {
  const stop = owner('recitation', false);
  expect(takeAudio('lecture')).toBeNull();
  expect(stop).not.toHaveBeenCalled();
});

test('waits for a recording to be saved', async () => {
  let saved = false;
  owner('recording', true, async () => {
    await Promise.resolve();
    saved = true;
  });
  await takeAudio('live');
  expect(saved).toBe(true);
});

test('a stop that throws, rejects or hangs does not block the next owner', async () => {
  jest.useFakeTimers();
  owner('recitation', true, () => {
    throw new Error('x');
  });
  owner('recording', true, () => Promise.reject(new Error('x')));
  owner('pair', true, () => new Promise(() => {}));
  const last = owner('recitation');
  const done = jest.fn();
  void takeAudio('live')!.then(done);
  expect(last).toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(STOP_TIMEOUT_MS);
  expect(done).toHaveBeenCalled();
  jest.useRealTimers();
});

test('unregistering removes it', () => {
  const stop = jest.fn();
  registerAudioOwner('recitation', { isActive: () => true, stop })();
  takeAudio('lecture');
  expect(stop).not.toHaveBeenCalled();
});
