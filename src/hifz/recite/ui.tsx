/** The reciter in a session, his settings, and what of his recitation is on the phone. */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { create } from 'zustand';

import { Txt } from '@/components/ui';

import { SURAS } from '@/mushaf/quran';

import { pageOf, pageStart } from '../engine/quran';
import { REP_STEPS } from '../model/session';
import { stepIn } from '../model/wird';
import { ar, ayahCount, ayahName, juzSeg, nTimes, pagesText, passage, suraName, suraSeg } from '../model/words';
import { say, setPrefs, useHifz, type Prefs } from '../store';
import { Bar, Btn, C, Chips, Fit, Ic, IconBtn, Link, Mut, Row, Seg, Select, Sheet, Step, Tog } from '../ui/kit';
import { offered, type Index, type Reciter } from './catalog';
import { bytesOf, current, download, forgetDownload, indexOf, openRecite, pagesOf, removeKept, resumeDownload, stopDownload, useRecite, type Job } from './files';
import { bytesOf as wordBytes, download as downloadWords, forgetDownload as forgetWords, openWords, removeKept as removeWords, resumeDownload as resumeWords, stopDownload as stopWords, useWords } from '@/tasmee/words';
import { changeHow, listen, pause, resume, step, stopListening, useListening } from './listen';

type Hear = Prefs['hear'];
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];
const LOOPS = [['none', 'لا يكرر'], ['ayah', 'كل آية'], ['passage', 'المقطع كله']] as const;
const LOOPS_PART = [['none', 'لا يكرر'], ['ayah', 'كل آية'], ['passage', 'الآيات المحددة']] as const;
const GAPS = [[0, 'بلا فاصل'], [1, 'بقدر الآية'], [2, 'بقدرها مرتين']] as const;
const TIMES = REP_STEPS.filter((n) => n !== 1);
const speed = (n: number) => `${ar(String(n).replace('.', '٫'))}×`;
const again = (h: Hear, part = false) => (h.loop === 'none' ? (part ? 'آيات محددة، مرة' : 'لا تكرار') : `${h.loop === 'ayah' ? 'الآية' : part ? 'المحددة' : 'المقطع'} ${h.n ? nTimes(h.n) : 'بلا حد'}`);
const mb = (n: number) => ar(Math.max(1, Math.round(n / 1048576)));

/** The list of reciters is asked for when a screen needs it. */
export function useReciter(): Reciter | null {
  const who = useHifz((h) => h.prefs.hear.who);
  const catalog = useRecite((x) => x.catalog);
  useEffect(() => void openRecite(), []);
  return useMemo(() => (catalog ? current(who) : null), [catalog, who]);
}
function setHear(x: Partial<Hear>): void {
  const hear = { ...useHifz.getState().prefs.hear, ...x };
  setPrefs({ hear });
  const r = current(hear.who);
  if (r) changeHow(r, hear);
}

// ── Some ayat of the passage, chosen to be heard alone ──
/** The ayat the student chose out of passage a..b: only they are recited, and «the passage» repeated is they. Gone with the app. */
type Part = { a: number; b: number; from: number; to: number };
const usePart = create<{ part: Part | null }>(() => ({ part: null }));
const within = (part: Part | null, a: number, b: number): [number, number] =>
  part && part.a === a && part.b === b && part.from >= a && part.to <= b && part.from <= part.to ? [part.from, part.to] : [a, b];
/** What is recited of passage a..b: the chosen ayat, or all of it. */
export const heardOf = (a: number, b: number): [number, number] => within(usePart.getState().part, a, b);
/** The ayat of the open page that are in the passage: what is offered first. */
const onPage = (a: number, b: number, g: number): [number, number] => {
  const p = pageOf(Math.min(b, Math.max(a, g)));
  return [Math.max(a, pageStart(p)), Math.min(b, pageStart(p + 1) - 1)];
};
function setPart(a: number, b: number, x: [number, number] | null): void {
  usePart.setState({ part: x ? { a, b, from: Math.min(x[0], x[1]), to: Math.max(x[0], x[1]) } : null });
  const hear = useHifz.getState().prefs.hear;
  // Chosen to be repeated together: that is what choosing them is for.
  if (x && hear.loop === 'none') setHear({ loop: 'passage' });
  // What plays now is of the choice before: the next press begins the new one.
  const s = useListening.getState();
  if (s.state !== 'off') stopListening();
}

/** A word pressed while the listening bar is open: the reciter recites from its ayah, in the student's settings. */
export function listenFrom(a: number, b: number, g: number): void {
  const hear = useHifz.getState().prefs.hear;
  const r = current(hear.who);
  let [A, B] = heardOf(a, b);
  // Outside the chosen ayat: he wants the passage again.
  if (g < A || g > B) {
    usePart.setState({ part: null });
    [A, B] = [a, b];
  }
  if (r) void listen(r, A, B, Math.min(B, Math.max(A, g)), hear);
}

/** In the listening sheet: all of the passage, or some of its ayat alone. */
function PartPick({ a, b, from }: { a: number; b: number; from: number }) {
  const part = usePart((x) => x.part);
  const [A, B] = within(part, a, b);
  const chosen = A !== a || B !== b || (!!part && part.a === a && part.b === b);
  if (a === b) return null;
  return (
    <>
      <Mut>ما الذي يتلوه؟</Mut>
      <Seg L={[['all', 'المقطع كله'], ['part', 'آيات أحدّدها']] as const} v={chosen ? 'part' : 'all'} onPick={(k) => setPart(a, b, k === 'part' ? onPage(a, b, from) : null)} />
      {chosen ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Select label="من" n={b - a + 1} v={A - a} text={(i) => ayahName(a + i)} onPick={(i) => setPart(a, b, [a + i, Math.max(a + i, B)])} />
            <Select label="إلى" n={b - a + 1} v={B - a} text={(i) => ayahName(a + i)} onPick={(i) => setPart(a, b, [Math.min(A, a + i), a + i])} />
          </View>
          <Mut size={12.5}>{`${ar(B - A + 1)} من آيات المقطع تُتلى وحدها. اختر في «ما الذي يكرره؟»: «الآيات المحددة» لتتكرر معًا، أو «كل آية» لتتكرر كل واحدة.`}</Mut>
        </>
      ) : null}
    </>
  );
}

/** Under the text: the ayah before and after, listening, and three of the settings. */
export function ListenBar({ a: all0, b: all1, from: at }: { a: number; b: number; /** Where the student is now. */ from: number }) {
  const part = usePart((x) => x.part);
  // From here on a..b is what is recited: the chosen ayat, or the whole passage.
  const [a, b] = within(part, all0, all1);
  const parted = a !== all0 || b !== all1;
  const from = Math.min(b, Math.max(a, at));
  const hear = useHifz((h) => h.prefs.hear);
  const r = useReciter();
  const noList = useRecite((x) => x.noList);
  const s = useListening();
  const [open, setOpen] = useState<'how' | 'who' | null>(null);
  if (!r)
    return noList ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Mut style={{ flex: 1 }}>تعذّر الوصول إلى التلاوات. تأكد من الاتصال بالإنترنت.</Mut>
        <Link t="أعد المحاولة" onPress={() => { useRecite.setState({ noList: false }); void openRecite(); }} />
      </View>
    ) : <ActivityIndicator color={C.primaryTeal} style={{ height: 48 }} />;
  const here = s.state !== 'off' && s.a === a && s.b === b;
  const g = here ? s.g : from;
  const on = here && (s.state === 'on' || s.state === 'wait');
  const press = () => {
    if (on) pause();
    else if (here && s.state === 'paused') void resume();
    else void listen(r, a, b, g, hear);
  };
  const now = !here ? 'اضغط زر التشغيل' : s.state === 'failed' ? 'تعذّر التحميل. تأكد من الاتصال، ثم شغّل مرة أخرى.' : s.state === 'wait' ? 'جارٍ التحميل…' : s.state === 'paused' ? 'متوقف مؤقتًا'
    : s.k === 'gap' ? 'ردّد الآن' : s.k === 'basmala' ? 'البسملة' : hear.loop === 'none' ? 'يتلو الآن' : `المرة ${ar(s.at)}${hear.n ? ` من ${ar(hear.n)}` : ''}`;
  const move = (by: 1 | -1) => (here && s.state !== 'failed' ? step(by) : void listen(r, a, b, Math.min(b, Math.max(a, g + by)), hear));
  return (
    <View style={{ gap: 7 }}>
      <View style={st.row}>
        <IconBtn icon="chevron-right" size={24} label="الآية السابقة" disabled={g <= a} onPress={() => move(-1)} />
        <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={on ? 'إيقاف التلاوة مؤقتًا' : 'تشغيل التلاوة'} style={({ pressed }) => [st.play, pressed && { opacity: 0.8 }]}>
          {here && s.state === 'wait' ? <ActivityIndicator color={C.onTealPrimary} /> : <Ic name={on ? 'pause' : 'play'} size={23} color={C.onTealPrimary} />}
        </Pressable>
        <IconBtn icon="chevron-left" size={24} label="الآية التالية" disabled={g >= b} onPress={() => move(1)} />
        <View style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
          <Txt size={14.5} weight="semibold" numberOfLines={1} style={{ lineHeight: 23 }}>{ayahName(g)}</Txt>
          <Mut size={12.5} numberOfLines={2}>{now}</Mut>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {([['القارئ', r.name, 'who'], ['التكرار', again(hear, parted), 'how'], ['السرعة', speed(hear.speed), 'how']] as const).map(([t, v, what]) => (
          <Pressable key={t} onPress={() => setOpen(what)} accessibilityRole="button" accessibilityLabel={`${t}: ${v}`} style={({ pressed }) => [st.pill, t === 'السرعة' && { flex: 0.7 }, pressed && { opacity: 0.75 }]}>
            <Mut size={11.5} style={{ lineHeight: 16 }}>{t}</Mut>
            <Fit size={13} weight="semibold" color={C.primaryTeal} numberOfLines={1} style={{ lineHeight: 20 }}>{v}</Fit>
          </Pressable>
        ))}
      </View>
      {parted ? (
        <View style={st.row}>
          <Mut size={12.5} style={{ flex: 1 }}>{`يتلو آيات محددة: ${passage(a, b)}`}</Mut>
          <Link t="المقطع كله" onPress={() => setPart(all0, all1, null)} />
        </View>
      ) : null}
      <Sheet open={open === 'who'} onClose={() => setOpen(null)} title="اختر القارئ">
        <Reciters now={r} pages={pagesOf(all0, all1)} onPick={(who) => { setHear({ who }); setOpen(null); }} />
      </Sheet>
      <Sheet open={open === 'how'} onClose={() => setOpen(null)} title="تلاوة القارئ" foot={<Btn t="تم" onPress={() => setOpen(null)} />}>
        <PartPick a={all0} b={all1} from={at} />
        <HearSettings part={parted} />
        <Get r={r} pages={pagesOf(all0, all1)} what="هذا المقطع" />
      </Sheet>
    </View>
  );
}

/** Whom to listen to: one press, and he goes on from the same ayah. */
function Reciters({ now, pages, onPick }: { now: Reciter; pages: readonly number[]; onPick: (id: string) => void }) {
  const catalog = useRecite((x) => x.catalog);
  const kept = useRecite((x) => x.kept);
  return (
    <View accessibilityRole="radiogroup">
      {offered(catalog).map((x) => {
        const on = x.id === now.id;
        const here = pages.every((p) => kept[x.id]?.has(p));
        return (
          <Pressable key={x.id} onPress={() => onPick(x.id)} accessibilityRole="radio" accessibilityLabel={x.name} accessibilityState={{ selected: on }} style={({ pressed }) => [st.who, on && { backgroundColor: C.picked }, pressed && { opacity: 0.75 }]}>
            <View style={{ flex: 1 }}>
              <Txt size={15.5} weight={on ? 'semibold' : 'medium'} style={{ lineHeight: 25 }}>{x.name}</Txt>
              <Mut size={12.5}>{[x.riwaya, here && 'هذا المقطع على هاتفك'].filter(Boolean).join(' · ')}</Mut>
            </View>
            {on ? <Ic name="check" size={20} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function HearSettings({ part = false }: { /** Some ayat were chosen: «the passage» is they. */ part?: boolean } = {}) {
  const hear = useHifz((h) => h.prefs.hear);
  const r = useReciter();
  const catalog = useRecite((x) => x.catalog);
  const noList = useRecite((x) => x.noList);
  const L = offered(catalog);
  return (
    <>
      <Mut>القارئ</Mut>
      {L.length ? <Chips L={L.map((x) => [x.id, x.name] as const)} on={(id) => id === r?.id} onPick={(who) => setHear({ who })} /> : <Mut>{noList ? 'تظهر أسماء القراء عند الاتصال بالإنترنت.' : 'جارٍ التحميل…'}</Mut>}
      {r ? <Mut size={12}>{[r.riwaya && `رواية ${r.riwaya}`, r.source && `المصدر: ${r.source}`].filter(Boolean).join('، ')}</Mut> : null}
      <Mut>ما الذي يكرره؟</Mut>
      <Seg L={part ? LOOPS_PART : LOOPS} v={hear.loop} onPick={(loop) => setHear({ loop })} />
      {hear.loop === 'none' ? null : <Row t="عدد المرات"><Step name="مرات التكرار" v={nTimes(hear.n)} onStep={(by) => setHear({ n: stepIn(TIMES, hear.n, by) })} /></Row>}
      <Mut>سكتة بعد كل آية لتردّدها</Mut>
      <Seg L={GAPS} v={hear.gap} onPick={(gap) => setHear({ gap })} />
      <Row t="السرعة"><Step name="السرعة" v={speed(hear.speed)} onStep={(by) => setHear({ speed: stepIn(SPEEDS, hear.speed, by) })} /></Row>
      <Tog on={hear.show} t="تظليل الآية أثناء التلاوة" onToggle={() => setHear({ show: !hear.show })} />
    </>
  );
}

// ── On the phone ──
const WHY: Record<NonNullable<Job['why']>, string> = {
  stopped: 'توقف التنزيل، وما نُزّل محفوظ.',
  live: 'توقف التنزيل أثناء المحاضرة المباشرة، ويكمل بعدها وحده.',
  offline: 'لا اتصال بالإنترنت. يكمل التنزيل وحده عند عودته.',
  nospace: 'المساحة في هاتفك لا تكفي. أفرغ منها ثم أكمل.',
  error: 'تعذّر إكمال التنزيل، وما نُزّل محفوظ.',
};
function useIndex(r: Reciter | null): Index | null {
  const [x, setX] = useState<Index | null>(null);
  useEffect(() => {
    let on = true;
    setX(null);
    if (r) void indexOf(r).then((i) => on && setX(i), () => {});
    return () => { on = false; };
  }, [r]);
  return x;
}
/** One button: download these pages, how far they are, or that they are here. */
function Get({ r, pages, what }: { r: Reciter; pages: readonly number[]; what: string }) {
  const kept = useRecite((x) => x.kept[r.id]);
  const job = useRecite((x) => x.job);
  const x = useIndex(r);
  const need = pages.filter((p) => !kept?.has(p));
  if (job) return <Progress job={job} />;
  if (!need.length)
    return (
      <View style={st.row}>
        <Ic name="check-circle" size={18} color={C.okInk} />
        <Mut style={{ flex: 1 }}>{`${what} على هاتفك، ويعمل دون إنترنت.`}</Mut>
        <Link bad t="احذفه" onPress={() => { removeKept(r.id, pages); say('حُذف من الهاتف', 'أعد تنزيله', () => download(r.id, pages)); }} />
      </View>
    );
  return (
    <View style={{ gap: 4 }}>
      <Btn soft icon="download" t={`${need.length < pages.length ? 'أكمل تنزيل' : 'نزّل'} ${what} (${mb(bytesOf(r, need, x))} م.ب)`} onPress={() => download(r.id, pages)} />
      <Mut size={12.5}>للاستماع دون إنترنت.</Mut>
    </View>
  );
}
function Progress({ job }: { job: Job }) {
  const name = useRecite((x) => x.catalog?.reciters.find((r) => r.id === job.id)?.name) ?? '';
  const done = job.total - job.left;
  return (
    <View style={{ gap: 7 }} accessibilityLiveRegion="polite">
      <Mut>{job.why ? WHY[job.why] : `جارٍ تنزيل تلاوة ${name}`}</Mut>
      <Bar f={done / Math.max(1, job.total)} />
      <View style={st.row}>
        <Mut style={{ flex: 1 }}>{`${ar(done)} من ${ar(job.total)} صفحة`}</Mut>
        {job.why && job.why !== 'live' && job.why !== 'offline' ? <Link t="أكمل" onPress={resumeDownload} /> : job.why ? null : <Link t="أوقفه" onPress={stopDownload} />}
        <Link bad t="ألغِه" onPress={() => { forgetDownload(); say('أُلغي ما بقي، وما نُزّل محفوظ'); }} />
      </View>
    </View>
  );
}
/** One line of what can be downloaded: chosen or not, how much it takes, or that it is here. */
function Item({ t, d, on, here, onToggle, onRemove }: { t: string; d: string; on: boolean; here: boolean; onToggle?: () => void; onRemove: () => void }) {
  return (
    <View style={st.row}>
      <Pressable disabled={here || !onToggle} onPress={onToggle} accessibilityRole="checkbox" accessibilityLabel={`${t}، ${d}`} accessibilityState={{ checked: here || on, disabled: here || !onToggle }} style={st.item}>
        <Ic name={here ? 'check-circle' : on ? 'check-square' : 'square'} size={20} color={here ? C.okInk : on ? C.primaryTeal : C.accentBrassMuted} />
        <View style={{ flex: 1 }}>
          <Txt size={14.5} weight="medium" style={{ lineHeight: 23 }}>{t}</Txt>
          <Mut size={12.5}>{d}</Mut>
        </View>
      </Pressable>
      {here ? <Link bad t="احذفه" onPress={onRemove} /> : null}
    </View>
  );
}
/** The reciter's download and the words' as one: how far both are together. */
function BothProgress({ jobs }: { jobs: readonly (Pick<Job, 'left' | 'total' | 'why'> & { t: string; kind: 'hear' | 'words' })[] }) {
  const now = jobs.find((j) => !j.why);
  const why = now ? null : jobs[0].why;
  const total = jobs.reduce((n, j) => n + j.total, 0);
  const done = total - jobs.reduce((n, j) => n + j.left, 0);
  const each = (hear: () => void, words: () => void) => () => jobs.forEach((j) => (j.kind === 'hear' ? hear() : words()));
  return (
    <View style={{ gap: 7 }} accessibilityLiveRegion="polite">
      <Mut>{why ? WHY[why] : `جارٍ تنزيل ${now!.t}`}</Mut>
      <Bar f={done / Math.max(1, total)} />
      <View style={st.row}>
        <Mut style={{ flex: 1 }}>{`${ar(done)} من ${ar(total)} ملف`}</Mut>
        {why && why !== 'live' && why !== 'offline' ? <Link t="أكمل" onPress={each(resumeDownload, resumeWords)} /> : why ? null : <Link t="أوقفه" onPress={each(stopDownload, stopWords)} />}
        <Link bad t="ألغِه" onPress={() => { each(forgetDownload, forgetWords)(); say('أُلغي ما بقي، وما نُزّل محفوظ'); }} />
      </View>
    </View>
  );
}
/** In the settings, one place for all that works with no connection: a part or the whole, of the reciter's recitation and of the words the app says. */
export function Downloads({ words = false }: { /** The app says words in a تسميع: theirs are offered too. */ words?: boolean }) {
  const r = useReciter();
  const catalog = useRecite((x) => x.catalog);
  const kept = useRecite((x) => x.kept);
  const job = useRecite((x) => x.job);
  const x = useIndex(r);
  const wx = useWords((s) => s.index);
  const wKept = useWords((s) => s.kept);
  const wJob = useWords((s) => s.job);
  const [by, setBy] = useState<'juz' | 'sura' | 'all'>('juz');
  const [juz, setJuz] = useState(29);
  const [sura, setSura] = useState(0);
  const [hear, setHear] = useState(true);
  const [spoken, setSpoken] = useState(true);
  useEffect(() => void (words && openWords()), [words]);
  if (!r && !words) return null;
  const [a, b] = by === 'juz' ? juzSeg(juz + 1) : by === 'sura' ? suraSeg(sura) : [0, 6235];
  const pages = pagesOf(a, b);
  const what = by === 'juz' ? `الجزء ${ar(juz + 1)}` : by === 'sura' ? `سورة ${suraName(sura)}` : 'المصحف كله';
  const needH = r ? pages.filter((p) => !kept[r.id]?.has(p)) : [];
  const needW = words && wx ? pages.filter((p) => !wKept.has(p)) : [];
  const both = !!r && words;
  const getH = needH.length > 0 && (hear || !both);
  const getW = needW.length > 0 && (spoken || !both);
  const bytes = (getH && r ? bytesOf(r, needH, x) : 0) + (getW ? wordBytes(needW, wx) : 0);
  const some = needH.length < (r ? pages.length : 0) || (words && !!wx && needW.length < pages.length);
  const jobs = [
    ...(job ? [{ ...job, kind: 'hear' as const, t: `تلاوة ${catalog?.reciters.find((o) => o.id === job.id)?.name ?? 'القارئ'}` }] : []),
    ...(wJob ? [{ ...wJob, kind: 'words' as const, t: 'كلمات الاستفتاح والتصحيح' }] : []),
  ];
  const go = () => {
    if (getH && r) download(r.id, pages);
    if (getW) downloadWords(pages);
  };
  const here = Object.entries(kept).filter(([, L]) => L.size);
  return (
    <>
      <Mut>نزّل ما تحفظه أو تراجعه، فيعمل والهاتف غير متصل بالإنترنت.</Mut>
      <Seg L={[['juz', 'جزء'], ['sura', 'سورة'], ['all', 'المصحف كله']] as const} v={by} onPick={setBy} />
      {by === 'juz' ? <Select hideLabel label="الجزء" n={30} v={juz} text={(i) => `الجزء ${ar(i + 1)}`} onPick={setJuz} />
      : by === 'sura' ? <Select hideLabel label="السورة" n={SURAS.length} v={sura} text={(i) => `${suraName(i)} (${ar(ayahCount(i))})`} onPick={setSura} /> : null}
      {by === 'all' ? null : <Mut size={12.5}>{pagesText(a, b)}</Mut>}
      {r ? (
        <Item
          t="تلاوة القارئ" here={!needH.length} on={hear} onToggle={both ? () => setHear(!hear) : undefined}
          d={needH.length ? `${r.name} · ${mb(bytesOf(r, needH, x))} م.ب · للاستماع والتكرار` : `${r.name} · على هاتفك`}
          onRemove={() => { removeKept(r.id, pages); say('حُذفت التلاوة من الهاتف', 'أعد تنزيلها', () => download(r.id, pages)); }}
        />
      ) : null}
      {words ? (
        <Item
          t="كلمات الاستفتاح والتصحيح" here={!!wx && !needW.length} on={spoken && !!wx} onToggle={both && wx ? () => setSpoken(!spoken) : undefined}
          d={!wx ? 'تعذّر الوصول إلى الخادم الآن' : needW.length ? `${mb(wordBytes(needW, wx))} م.ب · ينطقها التطبيق في التسميع` : 'على هاتفك'}
          onRemove={() => { removeWords(pages); say('حُذفت الكلمات من الهاتف', 'أعد تنزيلها', () => downloadWords(pages)); }}
        />
      ) : null}
      {jobs.length ? <BothProgress jobs={jobs} />
      : getH || getW ? <Btn soft icon="download" t={`${some ? 'أكمل تنزيل' : 'نزّل'} ${what} (${mb(bytes)} م.ب)`} onPress={go} />
      : needH.length || needW.length ? <Mut>اختر ما تنزّله.</Mut>
      : <Mut>{`${what} على هاتفك، ويعمل دون إنترنت.`}</Mut>}
      {here.length || wKept.size ? <Mut style={st.onPhone}>على هاتفك الآن</Mut> : null}
      {here.map(([id, L]) => {
        const who = catalog?.reciters.find((o) => o.id === id);
        return (
          <View key={id} style={st.row}>
            <View style={{ flex: 1 }}>
              <Txt size={14} weight="medium" style={{ lineHeight: 22 }}>{who ? `تلاوة ${who.name}` : 'قارئ لم يعد متاحًا'}</Txt>
              <Mut size={12.5}>{`${ar(L.size)} من ${ar(604)} صفحة${who ? ` · ${mb(bytesOf(who, [...L]))} م.ب` : ''}`}</Mut>
            </View>
            <Link bad t="احذفها كلها" onPress={() => { const was = [...L]; removeKept(id); say('حُذفت التلاوة من الهاتف', who ? 'أعد تنزيلها' : undefined, who ? () => download(id, was) : undefined); }} />
          </View>
        );
      })}
      {wKept.size ? (
        <View style={st.row}>
          <View style={{ flex: 1 }}>
            <Txt size={14} weight="medium" style={{ lineHeight: 22 }}>كلمات الاستفتاح والتصحيح</Txt>
            <Mut size={12.5}>{`${ar(wKept.size)} من ${ar(604)} صفحة${wx ? ` · ${mb(wordBytes([...wKept], wx))} م.ب` : ''}`}</Mut>
          </View>
          <Link bad t="احذف الكلمات" onPress={() => { const was = [...wKept]; removeWords(); say('حُذفت الكلمات من الهاتف', 'أعد تنزيلها', () => downloadWords(was)); }} />
        </View>
      ) : null}
    </>
  );
}
/** What the fold says while closed. */
export function useDownloadsText(): string {
  const kept = useRecite((x) => x.kept);
  const wKept = useWords((s) => s.kept);
  const n = Object.values(kept).reduce((m, L) => Math.max(m, L.size), 0);
  return [n ? `التلاوة ${ar(n)} صفحة` : '', wKept.size ? `الكلمات ${ar(wKept.size)} صفحة` : ''].filter(Boolean).join(' · ') || 'للعمل دون إنترنت';
}
export const hearText = (h: Hear, r: Reciter | null): string => [r?.name, again(h), h.speed === 1 ? '' : speed(h.speed)].filter(Boolean).join(' · ');

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  onPhone: { paddingTop: 10, marginTop: 4, borderTopWidth: 1, borderTopColor: C.borderSand2 },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.primaryTeal, alignItems: 'center', justifyContent: 'center' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  pill: { flex: 1, minHeight: 46, borderRadius: 13, backgroundColor: C.surfaceInset, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
