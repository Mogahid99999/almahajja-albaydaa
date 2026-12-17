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
import { suraOf, suraStart } from '@/hifz/engine/quran';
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
// Recording has its own tests (hifz-recording.test.tsx).
jest.mock('@/hifz/recording/useTake', () => ({ useTake: () => ({ state: '', rec: null, now: () => 0, start: async () => false, stop: async () => {}, save: async () => {}, drop: async () => () => {} }) }));
jest.mock('@/hifz/recording/Player', () => ({ RecPlayer: () => null }));
jest.mock('@/hifz/recording/files', () => ({ folderReady: async () => false, exists: () => false, isPublic: () => false }));
jest.mock('expo-sharing', () => ({ shareAsync: async () => {} }));
// So has listening (hifz-listening.test.tsx).
jest.mock('expo-audio', () => ({}));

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
import { PairView, SimilarHome } from '@/hifz/ui/screens/Similar';
import { ExamLog, ExamNew, ExamReady, ExamsHome } from '@/hifz/ui/screens/Exams';
import { ExamResult, ExamRun } from '@/hifz/ui/screens/ExamRun';
import { noteAccount, stopSync, useHifzSync } from '@/hifz/sync';
import { act, closeHifz, noteOf, openHifz, setDoc, useHifz } from '@/hifz/store';
/* eslint-enable import/first */

configure({ defaultIncludeHiddenElements: false });
// Whole flows over real screens: slow when every core is busy with other suites.
jest.setTimeout(20_000);
const ROUTES = { '': Home, pick: Pick, session: Session, own: Own, ward: Ward, 'juz/*': Juz, goal: GoalEdit, quiz: Random, settings: Settings, 'cycle/*': CycleView, 'cycle-edit': CycleEdit, log: Log, ranges: Ranges, spots: Spots, mutashabihat: SimilarHome, pair: PairView, exams: ExamsHome, 'exam-new': ExamNew, 'exam-ready': ExamReady, 'exam-log': ExamLog, exam: ExamRun, 'exam-result': ExamResult };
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
  await tap('اختبارات');
  await tap(/^المتشابهات/);
  await tap(/^البقرة.*البقرة|^البقرة/);
  expect([taps, path()]).toEqual([3, 'pair']);
  await open(ROUTES);
  await tap('اختبارات');
  await tap(/^المتشابهات/);
  await tap('اختبر نفسك فيها');
  await tap('ابدأ الاختبار');
  expect([taps, path()]).toEqual([4, 'exam']);
  expect(h().exam!.L.every((q) => q.k.startsWith('mt'))).toBe(true);
  await open(ROUTES);
  await tap('مراجعة');
  await tap(/^سورة البقرة/);
  await tap('ابدأ المراجعة');
  await tap('أتممت');
  const was = taps;
  await tap(/^اختبر نفسك في متشابهات المقطع/);
  expect([taps - was, path()]).toEqual([1, 'exam']);
});

describe('«اختبارات»', () => {
  const seen = () => screen.getAllByText(/./).map((n) => String(n.props.children)).join(' | ');
  /** Press a choice of the question on the screen. */
  async function answer(right: boolean) {
    const { L, done } = h().exam!;
    const q = L[done.length];
    const buttons = screen.getAllByRole('button').map((n) => String(n.props.accessibilityLabel)).filter((x) => !['الخروج من الاختبار', 'لا أعرف'].includes(x));
    expect(buttons).toHaveLength(3);
    await tap(buttons[right ? q.a : (q.a + 1) % 3]);
  }
  test('a new one: 3, every answer kept, left and taken up again, and the result', async () => {
    await juz30();
    await open(ROUTES);
    const before = JSON.stringify([h().st.ranges, h().plan]);
    await tap('اختبارات');
    await tap(/^اختبار جديد/);
    await tap('ابدأ الاختبار');
    expect([taps, path()]).toEqual([3, 'exam']);
    expect(h().exam!.L).toHaveLength(10);
    await answer(true);
    expect(seen()).toContain('صواب');
    await tap('التالي');
    await answer(false);
    await tap('التالي');
    await tap('لا أعرف');
    await tap('الخروج من الاختبار');
    expect(h().events.some((e) => e.kind === 'quiz')).toBe(false);
    // The app is closed, and opened again.
    const was = h().exam!;
    await cleanup();
    closeHifz();
    await openHifz('u1');
    expect(h().exam).toEqual(was);
    await open(ROUTES, 'exams');
    expect(seen()).toContain('أجبت عن ٣ من ١٠');
    await tap(/^أكمل اختبار جديد/);
    expect(seen()).toContain('السؤال ٤ من ١٠');
    for (let i = 3; i < 10; i++) {
      await answer(true);
      await tap(i === 9 ? 'النتيجة' : 'التالي');
    }
    expect(path()).toBe('exam-result');
    expect(seen()).toContain('أصبت في ٨ من ١٠');
    expect(seen()).toContain('قلت: لا أعرف');
    expect(h().exam).toBeNull();
    const [e, ...more] = h().events.filter((x) => x.kind === 'quiz');
    expect([more.length, e.exam!.n, e.exam!.q.length]).toEqual([0, 10, 10]);
    expect(JSON.stringify([h().st.ranges, h().plan])).toBe(before);
    await tap('أعد ما أخطأت فيه');
    expect([path(), h().exam!.L.length, h().exam!.m]).toEqual(['exam', 2, 'redo']);
  }, 20_000);
  test('one that suits the student: 2, from what they memorized, beginning with what went wrong', async () => {
    await juz30();
    await act({ events: [{ id: newId(), day: h().day, kind: 'quiz', exam: { v: 1, m: 'new', n: 1, q: [[7, 100, 1, 0, 0, 1, 101, 103, 99], [5, 5700, 1, 0, 0, 2, 77, 80, 90]] }, edited_at: 0 }] });
    await open(ROUTES);
    await tap('اختبارات');
    expect(seen()).toContain('خطآن لم تصححها بعد');
    await tap(/^اختبار يناسبك/);
    expect([taps, path()]).toEqual([2, 'exam']);
    const { L } = h().exam!;
    expect(L[0].g).toBe(5700);
    for (const q of L) if (q.k !== 'ord') expect(q.g >= suraStart(77) || q.x >= suraStart(77)).toBe(true);
  });
  test('a student with nothing recorded gets one too', async () => {
    await open(ROUTES, 'exams');
    await tap(/^اختبار يناسبك/);
    expect([path(), h().exam!.L.length]).toEqual(['exam', 10]);
  });
  test('a ready-made one: 3, the same questions, and the last result beside it', async () => {
    await open(ROUTES);
    await tap('اختبارات');
    await tap(/^اختبارات جاهزة/);
    await tap(/^القرآن كاملًا، الاختبار ١/);
    expect([taps, path()]).toEqual([3, 'exam']);
    const keys = h().exam!.L.map((q) => `${q.k}${q.g}`);
    await answer(true);
    await tap('الخروج من الاختبار');
    await tap(/^القرآن كاملًا، الاختبار ١/);
    expect(h().exam!.L.map((q) => `${q.k}${q.g}`)).toEqual(keys);
    // The one left was recorded with what was answered in it.
    expect(h().events.filter((e) => e.exam).map((e) => [e.exam!.t, e.exam!.q.length, e.exam!.n])).toEqual([['all1', 1, 30]]);
  });
  test('several suras, some types, and fewer questions than asked for', async () => {
    await open(ROUTES, 'exam-new');
    await tap('سور');
    await tap(/الإخلاص/);
    await tap(/الكوثر/);
    await tap(/^أنواع الأسئلة/);
    await tap('تتابع السور');
    await tap('المتشابهات');
    await tap('٥٠');
    await tap('ابدأ الاختبار');
    expect(path()).toBe('exam-new');
    expect(seen()).toContain('لا يتسع لعدد أكبر');
    await tap('ابدأ بها');
    const { L } = h().exam!;
    expect(path()).toBe('exam');
    expect(L.length).toBeGreaterThan(2);
    for (const q of L) expect([107, 111]).toContain(suraOf(q.g));
    expect(L.some((q) => q.k === 'ord' || q.k.startsWith('mt'))).toBe(false);
  });
  test('the words that differ are touched, and the two ayat compared', async () => {
    await prior(0, 6235);
    await open(ROUTES, 'exam-new', { ty: 'mt' });
    await tap('٥٠');
    await tap('ابدأ الاختبار');
    const x = h().exam!;
    const at = x.L.findIndex((q) => q.k === 'mtd');
    expect(at).toBeGreaterThanOrEqual(0);
    await step(async () => useHifz.setState({ exam: { ...x, L: [x.L[at]] } }));
    await open(ROUTES, 'exam');
    expect(seen()).toContain('المس ما اختلف في الثانية عن الأولى');
    const words = labels().filter((w) => !['الخروج من الاختبار', 'تحقّق', 'لا أعرف'].includes(w));
    await tap(words[0]);
    await tap('تحقّق');
    expect(seen()).toContain('قارن بينهما');
    await tap('النتيجة');
    expect(path()).toBe('exam-result');
    const row = h().events.find((e) => e.exam)!.exam!.q[0];
    expect(row.slice(6)).toHaveLength(1);
  });
  test('the record: newest first, progress, and each opens again', async () => {
    const exam = (ok: boolean) => ({ id: newId(), day: h().day, kind: 'quiz' as const, exam: { v: 1 as const, m: 'new' as const, n: 1, q: [[7, 100, 1, 0, 0, ok ? 0 : 1, 101, 103, 99]] }, edited_at: 0 });
    await act({ events: [exam(false), exam(true)] });
    await open(ROUTES, 'exam-log');
    expect(seen()).toContain('تقدمك');
    await tap(/^اختبار جديد/);
    expect(seen()).toContain('أصبت في ١ من ١');
  });
  /** Time passes in front of the student. */
  const wait = (s: number) => step(async () => void (await jest.advanceTimersByTimeAsync(s * 1000)));
  async function timed() {
    await juz30();
    await open(ROUTES, 'exam-new');
    await tap('الوقت، بلا وقت محدد');
    expect(labels()).toEqual(expect.arrayContaining(['٥ دقائق', '١٠ دقائق', '١٥ دقيقة', '٣٠ دقيقة']));
    await tap('٥ دقائق');
    await tap('ابدأ الاختبار');
    expect(path()).toBe('exam');
  }
  test('without a limit: no clock on the screen, and the time spent is recorded, not the time away', async () => {
    await juz30();
    await open(ROUTES, 'exam-new');
    await tap('٥');
    await tap('ابدأ الاختبار');
    expect(seen()).not.toMatch(/[٠-٩]:[٠-٩]{2}/);
    await wait(100);
    await answer(true);
    await tap('الخروج من الاختبار');
    jest.setSystemTime(Date.now() + DAY / 2);
    await open(ROUTES, 'exams');
    expect(seen()).not.toContain('بقي من الوقت');
    await tap(/^أكمل اختبار جديد/);
    for (let i = 1; i < 5; i++) {
      await wait(20);
      await answer(true);
      await tap(i === 4 ? 'النتيجة' : 'التالي');
    }
    const e = h().events.find((x) => x.exam)!;
    expect(e.dur).toBeGreaterThanOrEqual(180);
    expect(e.dur).toBeLessThan(190);
    expect([e.exam!.lim, e.exam!.out]).toEqual([undefined, undefined]);
    expect(seen()).toContain('المدة: ٣ دقائق');
  }, 20_000);
  test('with a limit: the time left is shown, and at its end the exam is handed in by itself', async () => {
    await timed();
    expect(seen()).toContain('٥:٠٠');
    await wait(61);
    expect(seen()).toContain('٣:٥٩');
    await answer(true);
    await tap('التالي');
    await answer(false);
    await tap('التالي');
    await tap('لا أعرف');
    await wait(240);
    expect([path(), h().exam]).toEqual(['exam-result', null]);
    const [e, ...more] = h().events.filter((x) => x.exam);
    expect([more.length, e.dur, e.exam!.lim, e.exam!.out, e.exam!.q.length]).toEqual([0, 300, 5, true, 3]);
    for (const x of ['أصبت في ١ من ١٠', 'الخطأ ١،', 'لا أعرف ١', 'دون جواب ٧', '٥ دقائق من ٥، وانتهى الوقت']) expect(seen()).toContain(x);
    await open(ROUTES, 'exam-log');
    expect(seen()).toContain('٥ دقائق من ٥، وانتهى الوقت');
  }, 20_000);
  test('a time of the student\'s own', async () => {
    await juz30();
    await open(ROUTES, 'exam-new');
    await tap(/^الوقت/);
    await tap('وقت آخر');
    await type('عدد الدقائق', '٤٥');
    expect(labels()).toContain('الوقت، ٤٥ دقيقة');
    await type('عدد الدقائق', '٩٩٩');
    expect(seen()).toContain('اكتب عددًا من ١ إلى ١٨٠');
    expect(labels()).toContain('الوقت، ٤٥ دقيقة');
    await type('عدد الدقائق', '7');
    await tap('ابدأ الاختبار');
    expect(h().exam!.lim).toBe(7);
    expect(seen()).toContain('٧:٠٠');
  });
  test('with a limit, closed and opened again: the clock did not begin again', async () => {
    await timed();
    await wait(60);
    await answer(true);
    await tap('الخروج من الاختبار');
    await cleanup();
    closeHifz();
    jest.setSystemTime(Date.now() + 60_000);
    await openHifz('u1');
    await open(ROUTES, 'exams');
    expect(seen()).toContain('بقي من الوقت ٣:٠٠');
    await tap(/^أكمل اختبار جديد/);
    expect(seen()).toContain('٣:٠٠');
    // Closed until after its time: handed in at the next opening, on the day it ended.
    const day = h().day;
    await cleanup();
    closeHifz();
    jest.setSystemTime(Date.now() + DAY);
    await step(() => openHifz('u1'));
    await wait(0);
    const [e, ...more] = h().events.filter((x) => x.exam);
    expect([more.length, h().exam, e.day, e.dur, e.exam!.out]).toEqual([0, null, day, 300, true]);
  }, 20_000);
  test('four actions: two by two on a narrow screen', async () => {
    await open(ROUTES);
    expect(['حفظ', 'مراجعة', 'تسميع', 'اختبارات'].every((x) => labels().includes(x))).toBe(true);
  });
});
test('the day a cycle begins: a month to choose from, today near at hand, nothing before it', async () => {
  await juz30();
  await open(ROUTES, 'cycle-edit');
  await tap(/^خيارات أخرى/);
  await tap(/^تبدأ في: اليوم/);
  expect(screen.getByText('ديسمبر ٢٠٢٦')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'الأربعاء، ١٦ ديسمبر' }).props.accessibilityState.disabled).toBe(true);
  expect(labels()).toEqual(expect.arrayContaining(['اليوم', 'غدًا', 'السبت القادم', 'الخميس، ١٧ ديسمبر، اليوم']));
  await tap('الشهر التالي');
  expect(screen.getByText('يناير ٢٠٢٧')).toBeTruthy();
  await tap('الثلاثاء، ٥ يناير');
  expect(labels()).toContain('تبدأ في: الثلاثاء، ٥ يناير');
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
  for (const [at, params] of [['', {}], ['', { t: 'mine' }], ['', { t: 'plans' }], ['own', {}], ['juz/1', {}], ['ranges', {}], ['spots', {}], ['log', {}], ['ward', {}], ['cycle-edit', {}], ['cycle-edit', { sard: '1' }], ['goal', {}], ['quiz', {}], ['settings', {}], ['mutashabihat', {}], ['pair', { k: pairKey(PAIRS[0]) }], ['exams', {}], ['exam-new', {}], ['exam-new', { ty: 'mt' }], ['exam-ready', {}], ['exam-log', {}]] as [string, Record<string, string>][]) {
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
