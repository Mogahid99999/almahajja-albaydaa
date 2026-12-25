/** ANR on return to the app after a long live or lecture with the phone locked (Play, 1.2.0). */
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { create } from 'zustand';

import { everyWhileSeen, quiet, setHidden } from '../quietStore';

afterEach(() => act(async () => setHidden(false)));

it('an hour of the position with the phone locked redraws nothing, then once on return', async () => {
  const store = quiet(create<{ sec: number }>(() => ({ sec: 0 })));
  let draws = 0;
  const At = () => {
    draws++;
    return <Text>{`الموضع ${store((s) => s.sec)}`}</Text>;
  };
  await render(<At />);
  await act(async () => store.setState({ sec: 1 }));
  expect(screen.getByText('الموضع 1')).toBeTruthy();
  const seen = draws;
  await act(async () => setHidden(true));
  let heard = 0;
  store.subscribe(() => heard++);
  await act(async () => { for (let i = 2; i <= 3600; i++) store.setState({ sec: i }); });
  expect(draws).toBe(seen);
  // What runs behind the screen is not held back.
  expect([store.getState().sec, heard]).toEqual([3600, 3599]);
  await act(async () => setHidden(false));
  expect(screen.getByText('الموضع 3600')).toBeTruthy();
  expect(draws).toBeLessThanOrEqual(seen + 2);
});

it('a component drawn meanwhile for another reason shows one picture, not half of each', async () => {
  const store = quiet(create(() => ({ a: 1, b: 1 })));
  const Two = () => <Text>{`${store((s) => s.a)}-${store((s) => s.b)}`}</Text>;
  const r = await render(<Two />);
  await act(async () => setHidden(true));
  await act(async () => store.setState({ a: 2, b: 2 }));
  await r.rerender(<Two />);
  expect(screen.getByText('1-1')).toBeTruthy();
  await act(async () => setHidden(false));
  expect(screen.getByText('2-2')).toBeTruthy();
});

it('a clock on the screen does not tick unseen, and is right at once on return', () => {
  jest.useFakeTimers();
  const f = jest.fn();
  const stop = everyWhileSeen(f, 1000);
  jest.advanceTimersByTime(2000);
  setHidden(true);
  jest.advanceTimersByTime(3_600_000);
  expect(f).toHaveBeenCalledTimes(2);
  setHidden(false);
  expect(f).toHaveBeenCalledTimes(3);
  stop();
  jest.advanceTimersByTime(5000);
  expect(f).toHaveBeenCalledTimes(3);
  jest.useRealTimers();
});
