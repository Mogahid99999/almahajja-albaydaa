/**
 * The module's real screens over a real SQLite, behind a small stack in place
 * of Expo Router. `tap` presses what a finger would: a press on something
 * absent, hidden or disabled fails, and every press is counted.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { DatabaseSync } from 'node:sqlite';
import { createContext, useContext, useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { View } from 'react-native';

// ── The stack ──
type Entry = { key: number; path: string; params: Record<string, string> };
let stack: Entry[] = [];
let keys = 0;
const listeners = new Set<() => void>();
const set = (s: Entry[]) => {
  stack = s;
  listeners.forEach((f) => f());
};
const Here = createContext<Entry>({ key: -1, path: '', params: {} });
type Href = string | { pathname: string; params?: Record<string, string> };
const entry = (h: Href): Entry => {
  const path = (typeof h === 'string' ? h : h.pathname).replace('/(student)', '').replace(/^\/hifz\/?/, '');
  return { key: keys++, path, params: (typeof h === 'string' ? undefined : h.params) ?? {} };
};
export const router = {
  push: (h: Href) => set([...stack, entry(h)]),
  replace: (h: Href) => set([...stack.slice(0, -1), entry(h)]),
  back: () => set(stack.slice(0, -1)),
  canGoBack: () => stack.length > 1,
  dismissTo: (h: Href) => {
    const e = entry(h);
    const at = stack.findIndex((x) => x.path === e.path);
    set(at < 0 ? [...stack.slice(0, -1), e] : [...stack.slice(0, at), { ...stack[at], params: e.params }]);
  },
  setParams: (p: Record<string, string>) => set([...stack.slice(0, -1), { ...stack[stack.length - 1], params: { ...stack[stack.length - 1].params, ...p } }]),
};
export const expoRouter = {
  router,
  useRouter: () => router,
  useLocalSearchParams: () => useContext(Here).params,
  useNavigation: () => ({ addListener: () => () => {} }),
  usePathname: () => `/hifz/${stack[stack.length - 1]?.path ?? ''}`,
  Redirect: () => null,
  useFocusEffect: (f: () => void | (() => void)) => {
    const { key } = useContext(Here);
    const top = stack[stack.length - 1]?.key === key;
    useEffect(() => (top ? f() : undefined), [f, top]);
  },
  Stack: () => null,
};
export const path = () => stack[stack.length - 1].path;

// ── The phone ──
export const files: Record<string, DatabaseSync> = {};

function Shown({ routes }: { routes: Record<string, ComponentType> }) {
  const L = useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => stack);
  const { Toast } = jest.requireActual<typeof import('@/hifz/ui/Toast')>('@/hifz/ui/Toast');
  return (
    <>
      {L.map((e, i) => {
        const at = routes[e.path] ? e.path : `${e.path.split('/')[0]}/*`;
        const Screen = routes[at];
        if (!Screen) throw new Error(`no screen: ${e.path}`);
        const [, rest] = e.path.split('/');
        const params = rest ? { ...e.params, j: rest, id: rest } : e.params;
        return <Here.Provider key={e.key} value={{ ...e, params }}><View testID={i === L.length - 1 ? 'top' : undefined} style={i < L.length - 1 ? { display: 'none' } : undefined}><Screen /></View></Here.Provider>;
      })}
      <Toast top />
    </>
  );
}
export let taps = 0;
export const settle = () => act(async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
});
async function layout() {
  // The session measures its paper before it draws it.
  for (const v of screen.container.queryAll((n) => !!n.props.onLayout)) await fireEvent(v, 'layout', { persist: () => {}, nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 420 } } });
}
export async function open(routes: Record<string, ComponentType>, at = '', params: Record<string, string> = {}) {
  await cleanup();
  set([{ key: keys++, path: at, params }]);
  const r = await render(<Shown routes={routes} />);
  await settle();
  taps = 0;
  return r;
}
const pressable = { disabled: false } as const;
export const labels = (): string[] => screen.queryAllByRole('button').concat(screen.queryAllByRole('radio'), screen.queryAllByRole('tab'), screen.queryAllByRole('switch'), screen.queryAllByRole('checkbox')).map((n) => String(n.props.accessibilityLabel ?? '?'));
export async function tap(name: string | RegExp, at = 0) {
  let el;
  for (const role of ['button', 'radio', 'tab', 'switch', 'checkbox'] as const) el ??= screen.queryAllByRole(role, { name, ...pressable })[at];
  if (!el) throw new Error(`not there to press: ${name}\n${path()}\n${labels().slice(0, 90).join(' | ')}`);
  taps++;
  await fireEvent.press(el);
  await settle();
  await layout();
  await settle();
}
export async function type(label: string | RegExp, text: string) {
  await fireEvent.changeText(screen.getByLabelText(label), text);
  await settle();
}
export { within };
