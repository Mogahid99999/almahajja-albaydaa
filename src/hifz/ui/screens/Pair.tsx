/**
 * Reciting to one's companion live (prototype: f-ui.js req/wait_/live_/lsum):
 * asking, waiting, the session, and its summary. The voice, the two lines and
 * what is kept are in pair/client.ts; nothing here decides anything of them.
 */
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sheetHeight } from '@/components/mushaf/MushafFrame';
import { MushafPage, type AyahMark, type SessionWords } from '@/components/mushaf/MushafPage';
import { Txt } from '@/components/ui';
import { useOnline } from '@/hooks/useOnline';
import { everyWhileSeen } from '@/lib/quietStore';
import { useQuranText } from '@/mushaf/text';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import type { Doc } from '../../db/store';
import { faces, type Seg as Span } from '../../engine/segs';
import { HIDE_ALL, hideRule, nextHidden } from '../../model/session';
import { sourceOf, suggest } from '../../model/suggest';
import { amount, ar, ayahName, clock, dayOf, juzSeg, minSec, nMin, nOf, pageNo, pageSeg, passage, when } from '../../model/words';
import * as pair from '../../pair/client';
import { usePair, type Banner, type Line, type PairState } from '../../pair/client';
import { noteOn, NOTE_MAX, other, seen } from '../../pair/model';
import { acceptChange, saveChange, type SumMark, type Summary } from '../../pair/summary';
import { doSocial, refreshSocial, useSocial } from '../../social';
import type { Mate, PairDate } from '../../social/types';
import { by, firstName } from '../../social/words';
import { act, noteOf, say, setPrefs, useHifz } from '../../store';
import { WordMask } from '../../wordMask';
import { AyahWords } from '../ayah';
import { DayField } from '../Calendar';
import { askPick, begin, leave, swapTo, to } from '../go';
import { Btn, C, Card, Empty, Field, H3, Head, Hint, Ic, IconBtn, Li, Link, Mut, P, Page, Seg, Select, Sheet, Two, useBack, type Icon } from '../kit';
import { Swipe } from '../Swipe';
import { useHafsFont, useMushaf } from '../useMushaf';
import { startsAt, Tool, ToPassage, TopBar } from './Session';

export const usePairOn = (): boolean => useHifzFlagsStore((f) => f.enabled && f.social && f.pair) && pair.canPair;
const APO = 'نعتذر، التسميع المشترك متوقف مؤقتًا. سنعيده قريبًا بإذن الله.';
const girlNow = () => !!useSocial.getState().snap?.girl;
const timeOf = (sec: number) => {
  const d = new Date(sec * 1000);
  return clock(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`);
};
const dateText = (x: Pick<PairDate, 'at'>, today: number) => `${when(dayOf(new Date(x.at * 1000)), today)} ${timeOf(x.at)}`;
const turnText = (iFirst: boolean, girl: boolean) => (iFirst ? by(girl, 'تسمّع أنت أولًا', 'تسمّعين أنتِ أولًا') : by(girl, 'يسمّع هو أولًا', 'تسمّع هي أولًا'));

/** My own passage to begin with: the last one recited to oneself, or what is best recited now. */
function useOffer(): [Span, (s: Span) => void] {
  return useState<Span>(() => {
    const { last, st, plan, day } = useHifz.getState();
    return last.test?.L[0] ?? suggest(st, plan, day, 'test') ?? juzSeg(30);
  });
}
const Mine = ({ seg, onPick }: { seg: Span; onPick: (s: Span) => void }) => (
  <Card><Li bare icon="book-open" lead="ما تسمّعه أنت" t={passage(...seg)} onPress={() => askPick({ k: 'mate', cur: seg, onPick: ([x]) => onPick(x) })} end={<Mut>تغيير</Mut>} /></Card>
);

// ── What there is to do now, in «اليوم» and on the companion's page ──
/** They already recited together near that time. */
const held = (d: PairDate, docs: Map<string, Doc>) => [...docs.values()].some((x) => x.kind === 'pair' && !!x.body && Math.abs((x.body as Summary).at / 1000 - d.at) < 3600);
const toAsk = (x?: PairDate) => to('pair-ask', x ? { f: x.first === x.mine ? 'me' : 'him' } : {});
export function PairRow({ place }: { place: 'today' | 'mate' }) {
  const on = usePairOn();
  const { phase, now, sum, line } = usePair();
  const snap = useSocial((x) => x.snap);
  const { day, docs } = useHifz();
  if (!on) return null;
  const row = (small: string, t: string, b: string, go: () => void) => (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderColor: C.accentBrass }}>
      <View style={{ flex: 1 }}><Mut>{small}</Mut><Txt size={15.5} weight="semibold">{t}</Txt></View>
      <Btn t={b} label={`${b}: ${t}`} onPress={go} style={{ flexGrow: 0 }} />
    </Card>
  );
  if (now?.live) return row('جلسة قائمة الآن', `التسميع مع ${now.name}`, 'ارجع إليها', () => to(phase === 'live' ? 'live' : 'wait'));
  if (sum) return row('جلسة لم تحفظ ملخصها', `التسميع مع ${sum.name}`, 'أكمل', () => to('pair-summary'));
  if (now) return row(waitTitle(line, now.name, !!snap?.girl), `التسميع مع ${now.name}`, 'افتح', () => to('wait'));
  const mate = snap?.mate;
  if (!snap || !mate) return null;
  const r = snap.pair;
  if (r && !r.mine && r.st === 'ask') return row(turnText(!r.first, snap.girl), by(snap.girl, `${firstName(mate.name)} يطلب التسميع الآن`, `${firstName(mate.name)} تطلب التسميع الآن`), 'اعرضه', () => to('wait'));
  const x = (snap.dates ?? []).find((d) => (d.st === 'yes' ? dayOf(new Date(d.at * 1000)) === day && !held(d, docs) : !d.mine && place === 'today'));
  if (!x) return null;
  return x.st === 'yes'
    ? row(`موعد اليوم، ${timeOf(x.at)}`, `التسميع مع ${mate.name}`, 'ابدأ', () => toAsk(x))
    : <Li icon="calendar" t={`موعد تسميع من ${mate.name}`} d={`${dateText(x, day)}، ينتظر موافقتك`} onPress={() => to('companion')} />;
}

/** On the companion's page: to ask, and the times agreed on. */
export function PairCard({ mate, girl }: { mate: Mate; girl: boolean }) {
  const on = usePairOn();
  const snap = useSocial((x) => x.snap);
  const { day, docs } = useHifz();
  if (!on) return null;
  const him = firstName(mate.name);
  const L = (snap?.dates ?? []).filter((d) => !held(d, docs));
  return (
    <>
      <PairRow place="mate" />
      <H3>سمّعا معًا</H3>
      <Mut>{by(girl, 'صوت فقط: يسمّع أحدكما، والنص أمام الآخر.', 'صوت فقط: تسمّع إحداكما، والنص أمام الأخرى.')}</Mut>
      <Btn icon="mic" t={by(girl, `اطلب التسميع مع ${him}`, `اطلبي التسميع مع ${him}`)} onPress={() => toAsk()} />
      {L.map((x) => (
        <Card key={x.id}>
          <View style={s.line}>
            <Ic name="calendar" size={18} />
            <View style={{ flex: 1 }}>
              <Txt size={15.5} weight="semibold">{dateText(x, day)}</Txt>
              <Mut>{x.st === 'yes' ? turnText(x.first === x.mine, girl) : x.mine ? by(girl, 'بانتظار موافقته', 'بانتظار موافقتها') : by(girl, `اقترحه ${him}`, `اقترحته ${him}`)}</Mut>
            </View>
          </View>
          <Two>
            {x.st === 'ask' && !x.mine ? <Btn t="أوافق" label={`أوافق على موعد ${dateText(x, day)}`} onPress={() => void doSocial('date_yes', { c: mate.c, ref: x.id }, { ok: `موعدكما ${dateText(x, day)}` })} /> : null}
            <Btn soft t={x.st === 'ask' && !x.mine ? 'أعتذر' : 'ألغِ الموعد'} onPress={() => void doSocial('date_off', { c: mate.c, ref: x.id }, { ok: 'أُلغي الموعد' })} />
          </Two>
        </Card>
      ))}
    </>
  );
}

// ── Asking ──
const half = (i: number) => clock(`${Math.floor(i / 2)}:${i % 2 ? '30' : '00'}`);
export function PairAsk() {
  const snap = useSocial((x) => x.snap);
  const { f } = useLocalSearchParams<{ f?: string }>();
  const online = useOnline();
  const phase = usePair((x) => x.phase);
  const day = useHifz((h) => h.day);
  const [first, setFirst] = useState<'me' | 'him'>(f === 'him' ? 'him' : 'me');
  const [seg, setSeg] = useOffer();
  const [when_, setWhen] = useState<'now' | 'date'>('now');
  const [d, setD] = useState(day + 1);
  const [h, setH] = useState(41); // 8:30 in the evening
  useBack(leave);
  useEffect(() => {
    if (phase === 'wait') swapTo('wait');
    else if (phase === 'live') swapTo('live');
  }, [phase]);
  const mate = snap?.mate;
  const head = <Head title="سمّعا معًا" sub={mate?.name} onBack={leave} />;
  if (!mate || !snap) return <Page head={head}><Empty t="يلزم للتسميع معًا رفيق قرآن. تدعوه من «معًا»." /></Page>;
  const him = firstName(mate.name);
  const at = new Date(d * 864e5);
  at.setFullYear(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
  at.setHours(Math.floor(h / 2), h % 2 ? 30 : 0, 0, 0);
  const due = Math.floor(+at / 1000);
  const send = async () => {
    if (when_ === 'now') return void (await pair.ask(first === 'me', seg));
    if (+at <= Date.now()) return say('مضى هذا الوقت. اختر وقتًا لاحقًا.');
    if (await doSocial('date', { c: mate.c, first: first === 'me', due }, { ok: `اقترحت ${dateText({ at: due }, day)}`, days: Math.max(0, d - day) })) leave();
  };
  const busy = phase === 'ask';
  return (
    <Page head={head} foot={<Btn big off={busy || (when_ === 'now' && !online)} t={busy ? 'يُرسل…' : when_ === 'now' ? 'أرسل الطلب' : 'اقترح الموعد'} onPress={() => void send()} />}>
      {when_ === 'now' && !online ? <Hint icon="wifi-off" t="التسميع المباشر يحتاج إلى اتصال. تستطيع التسميع وحدك الآن، أو اقتراح موعد يُرسل لاحقًا." /> : null}
      <H3>من يسمّع أولًا؟</H3>
      <Seg L={[['me', 'أنا'], ['him', him]] as const} v={first} onPick={setFirst} />
      <Mut>تتبادلان الأدوار في الجلسة متى شئتما.</Mut>
      <Mine seg={seg} onPick={setSeg} />
      <Mut>{by(snap.girl, 'ويختار رفيقك مقطعه بنفسه.', 'وتختار رفيقتك مقطعها بنفسها.')}</Mut>
      <H3>متى؟</H3>
      <Seg L={[['now', 'الآن'], ['date', 'موعد لاحق']] as const} v={when_} onPick={setWhen} />
      {when_ === 'date' ? (
        <Two>
          <View style={{ flex: 1 }}><DayField label="اليوم" v={d} min={day} today={day} onPick={setD} /></View>
          <Select label="الوقت" n={48} v={h} text={half} onPick={setH} />
        </Two>
      ) : null}
      <Mut>صوت فقط، حتى ٤٥ دقيقة. لا تُسجَّل الجلسة.</Mut>
    </Page>
  );
}

// ── Waiting ──
const WHY: Record<Line['why'], string> = {
  '': 'تبدأ الجلسة بعد لحظات.',
  off: APO,
  live: 'يوجد درس مباشر الآن. يبدأ التسميع بعد انتهائه، ومكانكما محفوظ.',
  cool: 'انتهى الدرس قبل قليل. نفتح الجلسات بعد دقائق، زوجًا بعد زوج.',
  soon: 'اقترب درس مباشر، فقلّلنا الجلسات الجديدة حتى ينتهي.',
  full: 'كل الأماكن مشغولة. تبدآن حين تنتهي جلسة قبلكما.',
  busy: 'الخدمة مزدحمة الآن. تبدآن حين يخف الضغط.',
};
function waitTitle(l: Line | null, name: string, girl: boolean): string {
  if (!l) return 'يتصل هاتفك…';
  if (l.st === 'wait') return by(girl, 'بانتظار موافقته', 'بانتظار موافقتها');
  if (l.st === 'queue') return !l.mate ? `ننتظر ${firstName(name)}` : l.why === 'off' ? 'مكانكما محفوظ' : `ترتيبكما ${ar(l.pos)}`;
  return 'حان دوركما';
}
const Big = ({ icon, t, d }: { icon: Icon; t: string; d?: string }) => (
  <View style={s.big}>
    <View style={s.disc}><Ic name={icon} size={28} color={C.onTealPrimary} /></View>
    <Txt weight="display" size={21} align="center" color={C.primaryTeal} style={{ lineHeight: 36 }} accessibilityLiveRegion="polite">{t}</Txt>
    {d ? <P align="center">{d}</P> : null}
  </View>
);
export function PairWait() {
  const { phase, now, line, net, sum } = usePair();
  const snap = useSocial((x) => x.snap);
  const online = useOnline();
  const [seg, setSeg] = useOffer();
  useBack(leave);
  // A notification led here: what is asked is asked now.
  useFocusEffect(useCallback(() => {
    if (usePair.getState().phase === 'none') void refreshSocial(true);
  }, []));
  const was = useRef(phase);
  useEffect(() => {
    if (phase === 'live') swapTo('live');
    else if (was.current === 'wait' && phase === 'none') {
      if (usePair.getState().sum) swapTo('pair-summary');
      else leave();
    }
    was.current = phase;
  }, [phase]);
  const girl = !!snap?.girl;
  const mate = snap?.mate;
  if (!now) {
    const r = snap?.pair;
    if (!mate || !r || r.mine || r.st !== 'ask')
      return (
        <Page head={<Head title="التسميع" onBack={leave} />}>
          {phase === 'ask' ? <ActivityIndicator color={C.primaryTeal} style={{ marginTop: 60 }} /> : (
            <>
              <Empty t="لا طلب قائم." />
              {sum ? <Btn t="أكمل ملخص جلستك" onPress={() => swapTo('pair-summary')} /> : mate ? <Btn soft t="اطلب التسميع" onPress={() => swapTo('pair-ask')} /> : null}
            </>
          )}
        </Page>
      );
    return (
      <Page head={<Head title="طلب تسميع" onBack={leave} />} foot={<><Btn big off={phase === 'ask' || !online} t="أقبل" onPress={() => void pair.accept(seg)} /><Btn soft t="أعتذر الآن" onPress={() => { pair.decline(); leave(); }} /></>}>
        <Big icon="mic" t={by(girl, `${mate.name} يطلب التسميع الآن`, `${mate.name} تطلب التسميع الآن`)} d={`${turnText(!r.first, girl)}، حتى ٤٥ دقيقة.`} />
        <Mine seg={seg} onPick={setSeg} />
      </Page>
    );
  }
  const him = firstName(now.name);
  const asked = line?.st === 'wait';
  const who: [string, string, boolean][] = [
    ['أنت', net ? 'مستعد' : 'يتصل هاتفك…', net],
    [him, !net ? 'غير معروف' : asked ? by(girl, 'لم يرد بعد', 'لم ترد بعد') : line?.mate ? 'مستعد' : by(girl, 'ليس على الشاشة', 'ليست على الشاشة'), net && !!line?.mate],
  ];
  const d = now.live ? 'نعيدك إلى جلستكما. ما سجّلته محفوظ.'
    : !line || !net ? 'طلبك محفوظ، ونعيد الاتصال.'
    : asked ? 'ينتهي الطلب إن لم يأت رد خلال خمس دقائق.'
    : line.st === 'queue' ? (line.told && !line.mate ? `أرسلنا إشعارًا إلى ${him}، وننتظر دقيقة.` : line.why === 'off' && line.msg ? line.msg : WHY[line.why])
    : 'تبدأ الجلسة الآن…';
  const queued = line?.st === 'queue';
  return (
    <Page head={<Head title={`التسميع مع ${him}`} onBack={leave} />}
      foot={<>{queued ? <Btn t="سمّع وحدك في الأثناء" onPress={() => begin('test', [now.seg])} /> : null}<Btn soft t={queued ? 'غادر الانتظار' : now.live ? 'أنهِ الجلسة' : 'ألغِ الطلب'} onPress={() => (now.live ? void pair.leaveLive() : pair.cancel())} /></>}>
      <Big icon={asked || !line ? 'send' : queued ? 'users' : 'check'} t={now.live ? 'انقطع الاتصال' : waitTitle(line, now.name, girl)} d={d} />
      <Card>
        {who.map(([n, t, ok]) => (
          <View key={n} style={s.line} accessible accessibilityLabel={`${n}: ${t}`}>
            <Txt size={15} style={{ flex: 1 }}>{n}</Txt>
            {ok ? <Ic name="check" size={16} color={C.okInk} /> : null}
            <Txt size={14.5} weight="medium" color={ok ? C.okInk : C.textMuted}>{t}</Txt>
          </View>
        ))}
      </Card>
      {now.live ? null : <Mine seg={now.seg} onPick={pair.setMine} />}
      {queued ? <Mut>تبدأ الجلسة وحدها حين يحين دوركما وأنتما مستعدان. وإن أغلقت التطبيق وصلك إشعار. ولا نعرف وقتًا دقيقًا للانتظار.</Mut> : null}
    </Page>
  );
}

// ── The session ──
/** Kept between two openings of the screen: what was uncovered stays so. */
const mask = new WordMask();
let covered = '';
const useTick = (on: boolean) => {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return;
    return everyWhileSeen(() => tick((n) => n + 1), 1000);
  }, [on]);
};
export function PairLive() {
  const p = usePair();
  const here = p.phase === 'live' && !!p.now?.s;
  const was = useRef(here);
  useEffect(() => {
    if (here) return void (was.current = true);
    if (p.phase === 'wait') swapTo('wait');
    else if (p.sum) swapTo('pair-summary');
    else if (was.current) leave();
    else swapTo('wait');
  }, [here, p.phase, p.sum]);
  return here ? <Live p={p} /> : null;
}
function Live({ p }: { p: PairState }) {
  const now = p.now!;
  const S = now.s!;
  const me = S.role === now.side;
  const girl = girlNow();
  const him = firstName(now.name);
  const [a, b] = S.seg[S.role];
  const known = me || now.met;
  const { text } = useQuranText();
  const font = useHafsFont();
  const look = useMushaf();
  const prefs = useHifz((h) => h.prefs);
  const { bottom } = useSafeAreaInsets();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [page, setPage] = useState(() => pageNo(S.g));
  const [ayah, setAyah] = useState<number | null>(null);
  const [end, setEnd] = useState(false);
  useBack(() => setEnd(true));
  useEffect(() => {
    pair.onScreen(true);
    return () => pair.onScreen(false);
  }, []);

  const key = `${now.id}.${S.turn}.${a}.${b}.${me}`;
  // Another turn or passage: its first page, and everything covered again.
  useLayoutEffect(() => {
    if (!text || covered === key) return;
    covered = key;
    mask.reset(hideRule(text, a, b, me ? HIDE_ALL : 0));
  }, [text, key, a, b, me]);
  useEffect(() => setPage(pageNo(usePair.getState().now?.s?.g ?? a)), [key, a]);
  const mine = useMemo(() => seen(S).filter((m) => m.by === now.side && m.turn === S.turn), [S, now.side]);
  useEffect(() => {
    if (me || !text) return;
    const on = new Set(mine.flatMap((m) => (m.i === undefined ? [] : [m.g * 1000 + m.i])));
    const base = hideRule(text, a, b, 0);
    mask.reset((g, w) => (on.has(g * 1000 + w) ? 'stumble' : base(g, w)));
  }, [me, text, mine, a, b]);
  const marks = useMemo(() => {
    const m = new Map<number, AyahMark>();
    for (const x of mine) if (x.i === undefined) m.set(x.g, { ...m.get(x.g), ...(x.t === undefined ? { stumble: true } : { note: true }) });
    return m;
  }, [mine]);
  useEffect(() => {
    const go = (g: number) => setPage(pageNo(g));
    pair.onGo.add(go);
    return () => void pair.onGo.delete(go);
  }, []);
  /** The next covered word, or ayah, from `from` on: its place as g·1000 + word. */
  const reveal = useCallback((from: number, one: boolean): number | null => {
    const words = text ? nextHidden(text, mask.get, { a, b, from: Math.min(b, Math.max(a, from)), one }) : [];
    if (!words.length) return null;
    mask.set(words, 'plain');
    const [g, w] = words[0];
    setPage(pageNo(g));
    pair.reach(g, true);
    return g * 1000 + w;
  }, [text, a, b]);
  useEffect(() => {
    if (!me) return;
    const f = (g: number) => {
      const at = reveal(g, true);
      if (at !== null) pair.showHint(at);
    };
    pair.onHint.add(f);
    return () => void pair.onHint.delete(f);
  }, [me, reveal]);
  const session = useMemo<SessionWords>(() => ({
    mask,
    marks,
    onWord: (words) => {
      const L = words.filter(([g]) => g >= a && g <= b);
      if (!L.length) return;
      if (!me) return pair.mark({ g: L[0][0], i: L[0][1] });
      const hidden = L.some(([g, w]) => mask.get(g, w) === 'hidden');
      mask.set(L, hidden ? 'plain' : 'hidden');
      if (hidden) pair.reach(L[0][0], true);
    },
    onAyah: (g) => !me && g >= a && g <= b && setAyah(g),
  }), [marks, a, b, me]);

  const [x, y] = [pageNo(a), pageNo(b)];
  const at = Math.min(y, Math.max(x, page)) - x;
  const from = Math.max(a, pageSeg(x + at)[0]);
  const turn = (i: number) => {
    setPage(x + i);
    if (me) pair.reach(Math.max(a, pageSeg(x + i)[0]));
    if (!prefs.swiped) setPrefs({ swiped: true });
  };
  const flow = prefs.view !== 'page';
  const sheetOf = (i: number): ReactNode => {
    if (!text) return null;
    const need = flow ? box.h : Math.max(box.h, sheetHeight(box.w));
    const one = <MushafPage page={x + i} mode={flow ? 'flex' : look.mode} level={prefs.size + 1} text={text} glyphs={look.glyphs} packUri={look.packUri} fontSet={look.fontSet} width={box.w} height={need} session={session} />;
    return flow ? one : <ToPassage y={startsAt(x + i, a, box.h, need)} room={box.h}>{one}</ToPassage>;
  };
  const away = p.room !== 'in' ? 'me' : !p.here ? 'him' : '';
  const busy = () => say('ننتظر عودة الاتصال');
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <TopBar title={known ? passage(a, b).replace(/^من /, '').replace(' إلى ', ' – ') : `التسميع مع ${him}`} sub={me ? by(girl, 'أنت تسمّع', 'أنتِ تسمّعين') : by(girl, `${him} يسمّع`, `${him} تسمّع`)} onClose={() => setEnd(true)} closeLabel="إنهاء الجلسة"
        onTitle={me && !away ? () => askPick({ k: 'mate', cur: [a, b], onPick: ([g]) => pair.setMine(g) }) : undefined}
        pages={known && y > x ? { at, n: y - x + 1, ayat: false, go: turn } : undefined} end={<Left until={now.until} />} />
      <Notice p={p} him={him} girl={girl} away={away} text={text} me={me} />
      <View style={{ flex: 1 }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox({ w: Math.round(width), h: Math.round(height) }); }}>
        {!known ? <View style={{ padding: 14 }}><Empty t={by(girl, `يدخل ${him} الآن، ثم يظهر مقطعه.`, `تدخل ${him} الآن، ثم يظهر مقطعها.`)} /></View>
          : !text || !font || !box.w ? <ActivityIndicator color={C.primaryTeal} style={{ marginTop: 60 }} />
          : <Swipe key={key} at={at} n={y - x + 1} width={box.w} strict={flow} nudge={!prefs.swiped} render={sheetOf} onTurn={turn} />}
      </View>
      <View style={[s.dock, { paddingBottom: 6 + bottom }]}>
        {me ? (
          <Two>
            <Btn soft t="اكشف كلمة" onPress={() => void (reveal(Math.max(S.g, from), true) ?? say('النص كله مكشوف'))} />
            <Btn soft t="اكشف آية" onPress={() => void (reveal(Math.max(S.g, from), false) ?? say('النص كله مكشوف'))} />
          </Two>
        ) : (
          <Mut align="center">{away ? 'الصوت متوقف' : !p.hisMic ? `ميكروفون ${him} مغلق` : by(girl, 'المس الكلمة التي يتعثر فيها، أو رقم الآية لملاحظة.', 'المسي الكلمة التي تتعثر فيها، أو رقم الآية لملاحظة.')}</Mut>
        )}
        <View style={{ flexDirection: 'row', gap: 7 }}>
          <Tool icon={p.mic ? 'mic' : 'mic-off'} t={p.mic ? 'صوتك مفتوح' : 'صوتك مغلق'} on={p.mic} onPress={() => void pair.openMic(!p.mic)} />
          <Tool icon={me ? 'help-circle' : 'message-circle'} t={me ? 'اطلب تلميحًا' : by(girl, 'لمّح له', 'لمّحي لها')} onPress={() => (away ? busy() : me ? pair.help() : pair.hint())} />
          <Tool icon="repeat" t="بدّل الدور" onPress={() => (away ? busy() : S.ask ? say(S.ask === now.side ? 'ننتظر الموافقة' : 'أجب عن الاقتراح أعلى الشاشة') : pair.trade('ask'))} />
        </View>
      </View>
      <Sheet open={end} onClose={() => setEnd(false)} title="إنهاء الجلسة؟" foot={<><Btn t="أنهِ الجلسة" onPress={() => { setEnd(false); void pair.leaveLive(); }} /><Btn soft t="أكمل التسميع" onPress={() => setEnd(false)} /></>}>
        <P>تنتهي عند الطرفين، ثم يظهر ملخصها. ما سجّلتماه محفوظ.</P>
        <Link t="اخرج من الشاشة وابقَ في الجلسة" onPress={() => { setEnd(false); leave(); }} />
      </Sheet>
      <MarkSheet key={ayah ?? -1} g={me ? null : ayah} text={text} onClose={() => setAyah(null)} him={him} girl={girl} />
    </View>
  );
}
function Left({ until }: { until: number }) {
  useTick(true);
  const sec = Math.max(0, Math.round((until - Date.now()) / 1000));
  return (
    <View style={s.left} accessible accessibilityLabel={`باقٍ ${nMin(Math.round(sec / 60))}`}>
      <Txt size={15} weight="semibold" color={sec <= pair.WARN_MS / 1000 ? C.bad : C.primaryTeal}>{minSec(sec)}</Txt>
      <Txt size={11} color={C.textMuted}>باقٍ</Txt>
    </View>
  );
}
/** One thing at a time, the most pressing. */
function Notice({ p, him, girl, away, text, me }: { p: PairState; him: string; girl: boolean; away: string; text: readonly string[] | null; me: boolean }) {
  const now = p.now!;
  const b: Banner | null = p.banner;
  useTick(!!away);
  const left = Math.max(0, Math.ceil((pair.DROP_MS - (Date.now() - (p.lost ?? Date.now()))) / 1000));
  const row = (icon: Icon, t: ReactNode, o: { bad?: boolean; end?: ReactNode } = {}) => (
    <View style={[s.banner, o.bad && { backgroundColor: '#f6e3da' }]} accessibilityLiveRegion="polite">
      <Ic name={icon} size={18} color={o.bad ? C.bad : C.hintInk} />
      <View style={{ flex: 1 }}>{typeof t === 'string' ? <Txt size={14} color={o.bad ? C.bad : C.hintInk} style={{ lineHeight: 22 }}>{t}</Txt> : t}</View>
      {o.end}
    </View>
  );
  const mini = (t: string, go: () => void, soft = false) => <Btn soft={soft} t={t} onPress={go} style={{ flexGrow: 0, minHeight: 40 }} />;
  const x = <IconBtn icon="x" size={17} color={C.hintInk} label="إخفاء" onPress={pair.closeBanner} />;
  if (b?.k === 'kill') return row('alert-circle', 'نعتذر، تُنهي الإدارة الجلسات الآن حفاظًا على استقرار الخدمة. ما سجّلتماه محفوظ.', { bad: true });
  if (away && now.met) return row('wifi-off', `${away === 'me' ? 'انقطع اتصالك. نعيدك، وما سجّلته محفوظ.' : by(girl, `انقطع اتصال ${him}. ننتظره، ومكانكما محفوظ.`, `انقطع اتصال ${him}. ننتظرها، ومكانكما محفوظ.`)} ${minSec(left)}`, { bad: true });
  if (away) return row('clock', away === 'me' ? 'يتصل الصوت…' : `ننتظر دخول ${him}`);
  const { ask } = now.s!;
  if (ask === other(now.side)) return row('repeat', by(girl, `${him} يقترح تبديل الدور`, `${him} تقترح تبديل الدور`), { end: <>{mini('موافق', () => pair.trade('ok'))}{mini('لاحقًا', () => pair.trade('nah'), true)}</> });
  if (ask) return row('repeat', `اقترحت تبديل الدور. ننتظر ${him}.`, { end: mini('تراجع', () => pair.trade('nah'), true) });
  if (b?.k === 'help' && !me) return row('help-circle', by(girl, `${him} يطلب تلميحًا`, `${him} تطلب تلميحًا`), { end: <>{mini('لمّح', () => pair.hint())}{x}</> });
  if (b?.k === 'hint' && me && text) {
    const g = Math.floor(b.g / 1000), w = b.g % 1000;
    return row('message-circle', <View style={s.line}><Txt size={14} color={C.hintInk}>{`تلميح من ${him}:`}</Txt><AyahWords text={text} g={g} from={w} to={w} size={20} /></View>, { end: x });
  }
  if (b?.k === 'old') return row('alert-circle', 'نسختا التطبيق مختلفتان، وقد لا تظهر العلامات في موضعها. حدّثا التطبيق بعد الجلسة.', { end: x });
  if (now.until - Date.now() <= pair.WARN_MS) return row('clock', 'بقي أقل من خمس دقائق.');
  return null;
}
function MarkSheet({ g, text, onClose, him, girl }: { g: number | null; text: readonly string[] | null; onClose: () => void; him: string; girl: boolean }) {
  const now = usePair((x) => x.now);
  const S = now?.s;
  const was = g !== null && S && now ? noteOn(S, now.side, g) : undefined;
  const [t, setT] = useState(was?.t ?? '');
  if (g === null || !S || !now) return null;
  const whole = seen(S).some((m) => m.by === now.side && m.turn === S.turn && m.g === g && m.i === undefined && m.t === undefined);
  return (
    <Sheet open onClose={onClose} title={ayahName(g)} foot={<Btn big t={was && !t.trim() ? 'احذف الملاحظة' : 'احفظ الملاحظة'} off={!was && !t.trim()} onPress={() => { onClose(); pair.note(g, t); }} />}>
      {text ? <AyahWords text={text} g={g} to={5} tail={text[g].split(' ').length > 6} size={19} /> : null}
      <Field label={`ملاحظة لـ${him}`} placeholder="مثل: راجع الوقف هنا" v={t} onChange={setT} lines={2} max={NOTE_MAX} />
      <Mut>{by(girl, 'تظهر له بعد الجلسة، وهو يقرر ما يضيفه إلى سجله.', 'تظهر لها بعد الجلسة، وهي تقرر ما تضيفه إلى سجلها.')}</Mut>
      <Two>
        <Btn soft icon="flag" t={whole ? 'أزل علامة الآية' : 'علّم الآية كلها'} onPress={() => { onClose(); pair.mark({ g }); }} />
        <Btn soft icon="message-circle" t="لمّح بأولها" onPress={() => { onClose(); pair.hint(g); }} />
      </Two>
    </Sheet>
  );
}

// ── Its summary ──
const END: Record<Summary['why'], (r: Summary, girl: boolean) => string> = {
  left: (r, girl) => (r.me ? '' : by(girl, 'أنهاها رفيقك.', 'أنهتها رفيقتك.')),
  time: () => 'انتهت المدة: ٤٥ دقيقة.',
  conn: () => 'انقطع الاتصال ولم يعد، فانتهت الجلسة.',
  admin: () => 'نعتذر، اضطررنا إلى إنهاء الجلسة حفاظًا على استقرار الخدمة. ما سجّلتماه محفوظ.',
};
export function PairSummary() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const fresh = usePair((x) => x.sum);
  const { docs, day, st, plan } = useHifz();
  const { text } = useQuranText();
  const girl = girlNow();
  const [busy, setBusy] = useState(false);
  const back = () => {
    if (usePair.getState().sum && !id) say('لم تحفظ الملخص بعد. تجده في «اليوم».', 'ارجع إليه', () => to('pair-summary'));
    leave();
  };
  useBack(back);
  const r = id ? (docs.get(`pair:${id}`)?.body as Summary | null | undefined) : fresh;
  if (!r) return <Page head={<Head title="ملخص الجلسة" onBack={leave} />}><Empty t="لا ملخص هنا." /></Page>;
  const put = (x: Summary) => (id ? void act({ docs: [{ kind: 'pair', key: x.id, body: x }] }).catch(() => {}) : pair.keepSum(x));
  const accept = (L: SumMark[]) => {
    const ids = new Set(L.map((m) => m.id));
    void act(acceptChange(L, (g) => noteOf(useHifz.getState().docs, g), day)).then(() => {
      put({ ...r, marks: r.marks.map((m) => (ids.has(m.id) ? { ...m, ok: true } : m)) });
      say(L.length > 1 ? 'أضفتها إلى سجلك' : 'أضفته إلى سجلك');
    }, () => {});
  };
  const save = async () => {
    setBusy(true);
    try {
      await act(saveChange(st, r, (a, b) => sourceOf(plan, 'test', [a, b])));
      pair.sumDone();
      say('حُفظ الملخص');
      leave();
    } catch {
      setBusy(false);
    }
  };
  const set = (i: number, x: Partial<Summary['turns'][number]>) => put({ ...r, turns: r.turns.map((t, j) => (j === i ? { ...t, ...x } : t)) });
  const his = r.marks.filter((m) => m.by === 'him');
  const mine = r.marks.filter((m) => m.by === 'me');
  const left = his.filter((m) => !m.ok);
  const end = END[r.why](r, girl);
  const card = (m: SumMark, own: boolean) => (
    <Card key={m.id}>
      <Mut>{ayahName(m.g)}</Mut>
      {text ? <AyahWords text={text} g={m.g} from={m.i === undefined ? 0 : Math.max(0, m.i - 2)} to={m.i === undefined ? 5 : m.i + 2} lead={(m.i ?? 0) > 2} tail size={19} look={(w) => (w === m.i ? 'picked' : undefined)} /> : null}
      {m.t ? <View style={s.line}><Ic name="edit-3" size={16} color={C.hintInk} /><P style={{ flex: 1 }}>{m.t}</P></View> : null}
      {!own ? null : m.ok ? (
        <View style={s.line}><Ic name="check" size={16} color={C.okInk} /><Txt size={14} color={C.okInk}>أضفته إلى سجلك</Txt></View>
      ) : <Btn soft t={m.t ? 'أضفها إلى ملاحظاتي' : 'أضفه إلى مواضع تعثري'} onPress={() => accept([m])} />}
    </Card>
  );
  return (
    <Page head={<Head title="ملخص الجلسة" sub={id ? `${when(r.d, day)}، ${timeOf(r.at / 1000)}` : undefined} onBack={back} />}
      foot={id ? <Btn big t="تم" onPress={leave} /> : <Btn big off={busy} t="احفظ الملخص" onPress={() => void save()} />}>
      <Big icon="check" t={`مع ${r.name}، ${nMin(Math.max(1, Math.round(r.sec / 60)))}`} d={end || undefined} />
      <Card>
        <H3>ما سمّعتماه</H3>
        {r.turns.map((t, i) => (
          <View key={t.id} style={{ gap: 8 }}>
            <View style={s.line}>
              <View style={{ flex: 1 }}><Mut>{t.w === 'me' ? 'أنت' : r.name}</Mut><Txt size={15} weight="medium">{passage(t.a, t.b)}</Txt></View>
              <Txt size={14} weight="semibold" color={t.no ? C.textMuted : C.okInk}>{t.no ? 'لم يُحسب' : amount(faces([[t.a, t.b]]), t.b - t.a + 1)}</Txt>
            </View>
            {t.w === 'me' && !id ? (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                {t.no ? null : <Select label="وصلت إلى" n={t.b0 - t.a + 1} v={t.b - t.a} text={(k) => `الآية ${ar(nOf(t.a + k))}`} onPick={(k) => set(i, { b: t.a + k })} />}
                <Btn soft t={t.no ? 'احسبه لي' : 'لم أسمّعه'} onPress={() => set(i, { no: !t.no })} style={{ flexGrow: 0 }} />
              </View>
            ) : null}
          </View>
        ))}
      </Card>
      {r.turns.some((t) => t.w === 'me') ? (
        <>
          <H3>{by(girl, 'ما علّمه لك رفيقك', 'ما علّمته لك رفيقتك')}</H3>
          {his.map((m) => card(m, true))}
          {left.length > 1 ? <Btn t="أضفها كلها" onPress={() => accept(left)} /> : null}
          <Mut>{his.length ? 'لا يدخل منها شيء سجلَّك إلا ما تضيفه بنفسك.' : 'لم يعلّم موضع تعثر.'}</Mut>
        </>
      ) : null}
      {mine.length ? <><H3>{by(girl, 'ما علّمته لرفيقك', 'ما علّمتِه لرفيقتك')}</H3>{mine.map((m) => card(m, false))}</> : null}
      <Card>
        <P>هل كان الصوت واضحًا؟ (اختياري)</P>
        <Seg L={[[1, 'نعم'], [0, 'لا']] as const} v={r.q ?? null} onPick={(q) => put({ ...r, q })} />
      </Card>
      <Mut>ملاحظات الرفيق رأي بشري، وليست حكمًا على إتقانك أو صحة تلاوتك.</Mut>
      {id ? <Link bad t="احذف الملخص" onPress={() => { void act({ docs: [{ kind: 'pair', key: r.id, body: null }] }).then(() => say('حُذف الملخص، وبقي ما سجّلته', 'تراجع', () => void act({ docs: [{ kind: 'pair', key: r.id, body: r }] }).catch(() => {})), () => {}); leave(); }} /> : null}
    </Page>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30 },
  big: { alignItems: 'center', gap: 8, paddingVertical: 14 },
  disc: { width: 62, height: 62, borderRadius: 31, backgroundColor: C.primaryTeal, alignItems: 'center', justifyContent: 'center' },
  left: { width: 52, alignItems: 'center', justifyContent: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.hint, borderRadius: 13, marginHorizontal: 10, marginBottom: 6, paddingVertical: 7, paddingHorizontal: 12, minHeight: 46 },
  dock: { backgroundColor: C.bgSandRaised, borderTopWidth: 1, borderTopColor: C.borderSand, paddingHorizontal: 12, paddingTop: 7, gap: 7 },
});
