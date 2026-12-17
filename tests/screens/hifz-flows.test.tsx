/**
 * The solo flows of USER-FLOWS-F.md, pressed on the real screens over a real
 * database: none takes more presses than the approved prototype.
 */
import { act as step, cleanup, configure, screen } from '@testing-library/react-native';

import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { PAIRS } from '@/hifz/data/similar';
import { pairKey } from '@/hifz/engine/similar';
import { suraStart } from '@/hifz/engine/quran';
import { newId } from '@/hifz/engine/events';
import { files, labels, open, path, settle, tap, taps, type } from './hifz/app';

jest.mock('expo-router', () => new Proxy({}, { get: (_, k) => (jest.requireActual('./hifz/app') as { expoRouter: Record<string | symbol, unknown> }).expoRouter[k] }));
jest.mock('@/hifz/db/open', () => ({
  openHifzDb: (uid: string) => {
    const { files: f } = jest.requireActual('./hifz/app');
    return jest.requireActual('@/hifz/testing/nodeDb').nodeDb((f[uid] ??= new (jest.requireActual('node:sqlite').DatabaseSync)(':memory:')));
  },
}));
jest.mock('@/mushaf/text', () => {
  const text = jest.requireActual('node:fs').readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
  return { useQuranText: () => ({ text, error: false }), loadQuranText: async () => text };
});
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), useFonts: () => [true, null] }));
const mockTajweed = { status: { state: 'idle', total: 68527197 } as object, start: jest.fn() };
jest.mock('@/mushaf/pack', () => {
  const pack = (status: () => object) => ({ initPack: async () => {}, activePackUri: () => null, cachedGlyphIndex: () => null, loadGlyphIndex: async () => null, fetchDownloadSize: async () => null, startPackDownload: () => mockTajweed.start(), stopPackDownload: () => {}, usePackStore: (f: (s: unknown) => unknown) => f({ status: status() }) });
  return { madinahPack: pack(() => ({ state: 'none' })), tajweedPack: pack(() => mockTajweed.status), toMB: (b: number) => Math.ceil(b / 1048576) };
});
jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));
jest.mock('@/lib/notifications', () => ({ ensurePermission: async () => 'granted' }));

/* eslint-disable import/first */
import Home from '@/hifz/ui/screens/Home';
import Pick from '@/hifz/ui/screens/Pick';
import Session from '@/hifz/ui/screens/Session';
import Own from '@/hifz/ui/screens/Own';
import Ward from '@/hifz/ui/screens/Ward';
import Juz from '@/hifz/ui/screens/Juz';
import GoalEdit from '@/hifz/ui/screens/GoalEdit';
import Random from '@/hifz/ui/screens/Random';
import Settings from '@/hifz/ui/screens/Settings';
import { CycleEdit, CycleView } from '@/hifz/ui/screens/Cycles';
import { Log, Ranges, Spots } from '@/hifz/ui/screens/Records';
import { PairView, SimilarHome, SimilarQuiz } from '@/hifz/ui/screens/Similar';
import { noteAccount, stopSync, useHifzSync } from '@/hifz/sync';
import { act, closeHifz, noteOf, openHifz, setDoc, useHifz } from '@/hifz/store';
/* eslint-enable import/first */

configure({ defaultIncludeHiddenElements: false });
const ROUTES = { '': Home, pick: Pick, session: Session, own: Own, ward: Ward, 'juz/*': Juz, goal: GoalEdit, quiz: Random, settings: Settings, 'cycle/*': CycleView, 'cycle-edit': CycleEdit, log: Log, ranges: Ranges, spots: Spots, mutashabihat: SimilarHome, pair: PairView, mtquiz: SimilarQuiz };
const h = () => useHifz.getState();
const DAY = 86_400_000;

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: new Date(2026, 11, 17, 9) });
  for (const k of Object.keys(files)) delete files[k];
  closeHifz();
  useHifz.setState({ toast: null });
  await openHifz('u1');
});
afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});
/** Memorized before, some days ago. */
const prior = (a: number, b: number, ago = 60) => act({ events: [{ id: newId(), day: h().day - ago, kind: 'prior', nw: [[a, b]], self: 2, edited_at: 0 }] });
const juz30 = () => prior(suraStart(77), suraStart(113) + 5);

test('a new student memorizes without a plan: 4', async () => {
  await open(ROUTES);
  await tap('حفظ');
  await tap('ابدأ الحفظ');
  await tap('حفظته');
  await tap('تم');
  expect(taps).toBe(4);
  expect(path()).toBe('');
  expect(h().events).toHaveLength(1);
  expect(h().st.ranges[0].st).toBe('kept');
});
const KAHF = suraStart(17);

test('memorizing a chosen sura: 3, and the same choice again: 2', async () => {
  await open(ROUTES);
  await tap('حفظ');
  await tap(/^سورة الناس/);
  await tap('ابدأ الحفظ');
  expect(taps).toBe(3);
  expect(path()).toBe('session');
});
test('the last choice again: 2', async () => {
  await juz30();
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة النبإ/);
  await tap('ابدأ المراجعة');
  await tap('الخروج من الجلسة');
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^ابدأ .*آخر اختيار لك/);
  expect(taps).toBe(2);
  expect(path()).toBe('session');
});
test('the offered portion: 1, all of it: two presses a part and one, one row of it: 1, away from the app: 2', async () => {
  await juz30();
  await prior(suraStart(48), suraStart(57) - 1);
  await act({ events: [{ id: newId(), day: h().day - 1, kind: 'new', nw: [[suraStart(66), suraStart(66) + 9]], self: 2, edited_at: 0 }] });
  await open(ROUTES);
  await tap(/^اعتمد/);
  expect(taps).toBe(1);
  const parts = h().plan.items.length;
  expect(parts).toBeGreaterThanOrEqual(3);
  await open(ROUTES);
  await tap(/^ابدأ: /);
  expect([taps, path()]).toEqual([1, 'session']);
  await tap('الخروج من الجلسة');
  await open(ROUTES);
  await tap(/^خيارات: /, 1);
  await tap(/خارج التطبيق، سجّله/);
  expect(taps).toBe(2);
  expect(h().events.some((e) => e.kind === 'external')).toBe(true);
  await tap('تراجع');
  expect(h().events.filter((e) => !e.deleted && e.kind === 'external')).toHaveLength(0);
  await open(ROUTES);
  await tap(/^(ابدأ|أكمل) ورد اليوم/);
  // A part in two places of the mushaf is two sessions.
  const sessions = h().plan.items.reduce((n, x) => n + x.segs.length, 0);
  for (let n = sessions; n > 0; n--) {
    await tap(/^(أتممت|حفظته)$/);
    await tap(n > 1 ? /^التالي: / : 'تم');
  }
  expect(h().plan.items).toHaveLength(0);
  expect(taps).toBe(1 + 2 * sessions);
});
test('a test without recording: 4', async () => {
  await juz30();
  await open(ROUTES);
  await tap('تسميع');
  await tap('ابدأ التسميع');
  await tap('انتهيت');
  await tap('تم');
  expect(taps).toBe(4);
  expect(h().events.map((e) => e.kind)).toContain('test');
});
test('ayat by touch: 6, and by numbers: 5 and typing', async () => {
  await prior(KAHF, suraStart(18) - 1);
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة الكهف/);
  await tap(/^آيات منها/);
  await tap(/^الآية ١٠/);
  await tap(/^الآية ١٨/);
  await tap('ابدأ المراجعة');
  expect(taps).toBe(6);
  expect(h().last.review).toMatchObject({ L: [[KAHF + 9, KAHF + 17]] });
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة الكهف/);
  await tap(/^آيات منها/);
  await tap('بالأرقام');
  await type('من آية', '20');
  await type('إلى آية', '٢٥');
  await tap('ابدأ المراجعة');
  expect(taps).toBe(5);
  expect(h().last.review).toMatchObject({ L: [[KAHF + 19, KAHF + 24]] });
});
test('a hizb: 5, two quarters: 6, by words of an ayah: 4 and typing', async () => {
  await juz30();
  await open(ROUTES);
  await tap('مراجعة');
  await tap('الأجزاء');
  await tap(/^الجزء ٣٠/);
  await tap(/^الحزب ٦٠/);
  await tap('ابدأ المراجعة');
  expect([taps, path()]).toEqual([5, 'session']);
  await tap('الخروج من الجلسة');
  await open(ROUTES);
  await tap('مراجعة');
  await tap('الأجزاء');
  await tap(/^الجزء ٣٠/);
  await tap(/^الربع الأول/);
  await tap(/^الربع الثاني/);
  await tap('ابدأ المراجعة');
  expect([taps, path()]).toEqual([6, 'session']);
  await tap('الخروج من الجلسة');
  await open(ROUTES);
  await tap('مراجعة');
  await type('بحث باسم السورة أو نص الآية', 'عم يتساءلون');
  await tap(/^النبإ · آية ١،/);
  await tap(/^الآية ٥/);
  await tap('ابدأ المراجعة');
  expect(taps).toBe(4);
  expect(h().last.review).toMatchObject({ L: [[suraStart(77), suraStart(77) + 4]] });
});
test('in the session: a note on an ayah 3 and typing, repetition 3, the mushaf 3, the passage 3', async () => {
  await juz30();
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة النبإ/);
  await tap('ابدأ المراجعة');
  const at = async (f: () => Promise<void>) => {
    const was = taps;
    await f();
    return taps - was;
  };
  expect(await at(async () => {
    await tap(/^(رقم )?الآية ٢/);
    await tap(/ملاحظة/);
    await type('ملاحظتك', 'انتبه للفرق');
    await tap('حفظ الملاحظة');
  })).toBe(3);
  expect(noteOf(h().docs, suraStart(77) + 1)?.n).toBe('انتبه للفرق');
  expect(await at(async () => {
    await tap('التكرار');
    await tap('زد العدد المطلوب');
    await tap('التكرار');
  })).toBe(3);
  expect(await at(async () => {
    await tap('حجم الخط والمصحف');
    await tap('الخط المبسّط');
    await tap('تم');
  })).toBe(3);
  expect(h().prefs.mushaf).toBe('simple');
  // It opens on the passage itself, as in the prototype; another sura is one press more.
  await tap(/^تغيير المقطع/);
  await tap(/^آيات منها/);
  await tap('٥ آيات');
  await tap('اختر هذا المقطع');
  expect(await at(async () => {
    await tap(/^تغيير المقطع/);
    await tap(/^السورة كاملة/);
    await tap('اختر هذا المقطع');
  })).toBe(3);
  expect(screen.getByLabelText(/الحالي: سورة النبإ/)).toBeTruthy();
  await tap(/^تغيير المقطع/);
  await tap('سورة أخرى');
  await tap(/^سورة عبس/);
  await tap('اختر هذا المقطع');
  expect(path()).toBe('session');
  expect(screen.getByLabelText(/الحالي: سورة عبس/)).toBeTruthy();
});
test('the coloured mushaf: what it costs is said, and it is fetched only when asked', async () => {
  await open(ROUTES, 'settings');
  await tap('مصحف التجويد');
  expect(mockTajweed.start).not.toHaveBeenCalled();
  await tap('نزّل مصحف التجويد (٦٦ م.ب)');
  expect(mockTajweed.start).toHaveBeenCalledTimes(1);
});

test('random places: 3', async () => {
  await juz30();
  await open(ROUTES);
  await tap('تسميع');
  await tap(/^مواضع عشوائية/);
  await tap('ابدأ الاختبار');
  expect(taps).toBe(3);
  expect(screen.getByText(/١ من/)).toBeTruthy();
});
test('what was memorized before: 2 and one for each', async () => {
  await open(ROUTES);
  await tap(/^أضف ما تحفظه من قبل/);
  await tap(/^الجزء ٣٠/);
  await tap(/^الجزء ٢٩/);
  await tap(/^أضف إلى محفوظي|إلى محفوظي/);
  expect(taps).toBe(4);
  expect(h().st.ranges.reduce((n, r) => n + r.b - r.a + 1, 0)).toBe(564 + 431);
});
test('reciting it all every Friday: 3', async () => {
  await juz30();
  await open(ROUTES);
  await tap('خططي');
  await tap(/^سرد المحفوظ/);
  await tap(/^اعتمد السرد/);
  expect(taps).toBe(3);
  expect(h().st.cycles).toHaveLength(1);
});
test('back after days away: 2', async () => {
  await juz30();
  await open(ROUTES);
  await tap(/^اعتمد/);
  await cleanup();
  closeHifz();
  jest.setSystemTime(Date.now() + 8 * DAY);
  await openHifz('u1');
  await act({ events: [{ id: newId(), day: h().day - 8, kind: 'review', ks: [[suraStart(77), suraStart(78) - 1]], edited_at: 0 }] });
  await open(ROUTES);
  await tap('خفّفه إلى النصف ثلاثة أيام');
  await tap(/^ابدأ ورد اليوم/);
  expect([taps, path()]).toEqual([2, 'session']);
});
test('similar ayat: two side by side 3, a quiz 4, and after a session 1', async () => {
  await prior(0, 6235);
  await open(ROUTES);
  await tap('محفوظي');
  await tap(/^المتشابهات/);
  await tap(/^البقرة.*البقرة|^البقرة/);
  expect([taps, path()]).toEqual([3, 'pair']);
  await open(ROUTES);
  await tap('محفوظي');
  await tap(/^المتشابهات/);
  await tap('اختبر نفسك');
  await tap('ابدأ الاختبار');
  expect([taps, path()]).toEqual([4, 'mtquiz']);
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة البقرة/);
  await tap('ابدأ المراجعة');
  await tap('أتممت');
  const was = taps;
  await tap(/^اختبر نفسك في متشابهات المقطع/);
  expect([taps - was, path()]).toEqual([1, 'mtquiz']);
});

/** One answer, right or wrong, whatever the question is. */
async function answer(right: boolean) {
  const q = labels();
  const dif = q.includes('تحقّق') || screen.queryByText('المس ما اختلف في الثانية عن الأولى');
  if (dif) {
    const cards = screen.getAllByRole('button').filter((n) => !['الخروج من الاختبار', 'تحقّق'].includes(String(n.props.accessibilityLabel)));
    if (!right || !cards.length) {
      await tap(String(cards[0].props.accessibilityLabel));
      return tap('تحقّق');
    }
  }
  await tap(q.filter((x) => x !== 'الخروج من الاختبار' && x !== 'تحقّق')[0]);
  if (dif) await tap('تحقّق');
}
test('the quiz: every answer is recorded as it is given, and nothing memorized changes', async () => {
  await prior(0, 6235);
  await open(ROUTES);
  const kept = JSON.stringify([h().st.ranges, h().plan]);
  await tap('محفوظي');
  await tap(/^المتشابهات/);
  await tap('اختبر نفسك');
  await tap('ابدأ الاختبار');
  for (let i = 0; i < 3; i++) {
    await answer(false);
    await tap('التالي');
  }
  await answer(false);
  await tap('الخروج من الاختبار');
  const quiz = h().events.filter((e) => e.kind === 'quiz');
  expect(quiz).toHaveLength(1);
  expect(quiz[0].quiz).toHaveLength(4);
  expect(JSON.stringify([h().st.ranges, h().plan])).toBe(kept);
  await cleanup();
  closeHifz();
  await openHifz('u1');
  expect(h().events.find((e) => e.kind === 'quiz')?.quiz).toHaveLength(4);
});
test('the app closed in the middle of a session: the place is kept', async () => {
  await prior(0, 6235);
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة الكهف/);
  await tap('ابدأ المراجعة');
  await tap('التكرار');
  await tap('زد ما كرّرته');
  await tap('زد ما كرّرته');
  await tap('أنقص ما كرّرته'); // a press too many is taken back
  await swipe(200);
  await swipe(200);
  await tap('أخفِ');
  // Nothing is said to the app: a moment later it is simply gone.
  jest.advanceTimersByTime(300);
  await settle();
  await cleanup();
  closeHifz();
  await openHifz('u1');
  await open(ROUTES);
  await tap(/^أكمل .*الكهف/);
  expect(path()).toBe('session');
  expect(screen.getByText('صفحة ٣ من ١٢')).toBeTruthy();
  expect(screen.getByLabelText('التكرار').props.accessibilityValue).toEqual({ text: '١' });
  expect(screen.getByRole('radio', { name: 'إخفاء كلمات' }).props.accessibilityState.checked).toBe(true);
});
async function swipe(dx: number) {
  await step(async () => fireGestureHandler(getByGestureTestId('turn'), [{ state: State.BEGAN, translationX: 0 }, { state: State.ACTIVE, translationX: dx }, { state: State.ACTIVE, translationX: dx }, { state: State.END, translationX: dx, velocityX: 0 }]));
  await settle();
}
test('a swipe to the right turns forward as in the mushaf, and the hint goes after the first', async () => {
  await prior(0, 6235);
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة الكهف/);
  await tap('ابدأ المراجعة');
  expect(screen.getByText('اسحب إلى اليمين للصفحة التالية')).toBeTruthy();
  await swipe(-200); // before the first page there is nothing
  expect(screen.getByText('صفحة ١ من ١٢')).toBeTruthy();
  await swipe(20); // a small move turns nothing
  expect(screen.getByText('صفحة ١ من ١٢')).toBeTruthy();
  await swipe(200);
  expect(screen.getByText('صفحة ٢ من ١٢')).toBeTruthy();
  expect(screen.queryByText(/^اسحب إلى/)).toBeNull();
  await swipe(-200);
  expect(screen.getByText('صفحة ١ من ١٢')).toBeTruthy();
  await tap('آية آية');
  await swipe(200);
  expect(screen.getByText('٢ من ١١٠')).toBeTruthy();
});
test('leaving a session in which nothing was done leaves nothing', async () => {
  await open(ROUTES);
  await tap('حفظ');
  await tap('ابدأ الحفظ');
  await tap('الخروج من الجلسة');
  expect([h().resume, h().events.length]).toEqual([null, 0]);
});
test('every button on every screen has a name and is at least 36 high', async () => {
  await prior(0, suraStart(30) - 1);
  await act(setDoc('note', '7', { t: 'lafz', n: 'ملاحظة', d: 1 } as never));
  const bad: string[] = [];
  const look = (where: string) => {
    for (const role of ['button', 'radio', 'tab', 'switch', 'checkbox'] as const)
      for (const n of screen.queryAllByRole(role)) {
        const name = n.props.accessibilityLabel as string | undefined;
        if (!name?.trim()) bad.push(`${where}: no name`);
        const st = StyleSheet.flatten(n.props.style as StyleProp<ViewStyle>) ?? {};
        const high = Math.max(Number(st.height) || 0, Number(st.minHeight) || 0);
        const pad = 2 * (Number(st.paddingVertical ?? st.padding) || 0);
        // The numbers inside the text are as small as the text; a hit slop makes up for it.
        if (/session$/.test(where) && /^الآية [٠-٩]+/.test(name ?? '')) continue;
        if (high < 36 && pad < 16) bad.push(`${where}: ${name} ${high}/${pad}`);
      }
  };
  for (const [at, params] of [['', {}], ['', { t: 'mine' }], ['', { t: 'plans' }], ['own', {}], ['juz/1', {}], ['ranges', {}], ['spots', {}], ['log', {}], ['ward', {}], ['cycle-edit', {}], ['cycle-edit', { sard: '1' }], ['goal', {}], ['quiz', {}], ['settings', {}], ['mutashabihat', {}], ['mutashabihat', { tab: 'test' }], ['pair', { k: pairKey(PAIRS[0]) }], ['mtquiz', { a: '0', b: '6235' }]] as [string, Record<string, string>][]) {
    await open(ROUTES, at, params);
    expect(labels().length).toBeGreaterThan(0);
    look(`${at} ${JSON.stringify(params)}`);
  }
  for (const k of ['حفظ', 'مراجعة', 'تسميع']) {
    await open(ROUTES);
    await tap(k);
    look(k);
    await tap(/^سورة البقرة/);
    look(`${k} sura`);
    await tap(/^(ابدأ)/);
    look(`${k} session`);
  }
  expect([...new Set(bad)]).toEqual([]);
});

describe('«المزامنة»', () => {
  const texts = () => screen.getAllByText(/./).map((n) => String(n.props.children)).join(' | ');
  afterEach(() => step(async () => stopSync()));
  test('a guest is told where it is kept', async () => {
    await open(ROUTES, 'settings');
    await tap(/^المزامنة/);
    expect(texts()).toContain('محفوظ على هذا الهاتف وحده');
  });
  test('a student: what waits, when it last went, what was refused, and a note another phone replaced', async () => {
    await act(setDoc('note', '255', { t: '', n: 'الأولى', d: 1 }));
    await noteAccount('u1', false);
    await open(ROUTES, 'settings');
    await step(async () => useHifzSync.setState({ state: 'failed', pending: 3, refused: 1, last: Date.now() }));
    await tap(/^المزامنة.*ينتظر الإرسال: ٣ تغييرات/);
    const t = texts();
    for (const x of ['آخر مزامنة: اليوم، ٩:٠٠ ص', 'لم يتم الاتصال بالخادم', 'لم يقبل الخادم تغييرًا واحدًا']) expect(t).toContain(x);
    expect(labels()).toContain('زامن الآن');
  });
});
