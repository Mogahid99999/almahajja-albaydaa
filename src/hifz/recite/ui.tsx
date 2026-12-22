/** The reciter in a session, his settings, and what of his recitation is on the phone. */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import { SURAS } from '@/mushaf/quran';

import { REP_STEPS } from '../model/session';
import { stepIn } from '../model/wird';
import { ar, ayahCount, ayahName, juzSeg, nTimes, pagesText, suraName, suraSeg } from '../model/words';
import { say, setPrefs, useHifz, type Prefs } from '../store';
import { Bar, Btn, C, Chips, Fit, Ic, IconBtn, Link, Mut, Row, Seg, Select, Sheet, Step, Tog } from '../ui/kit';
import { offered, type Index, type Reciter } from './catalog';
import { bytesOf, current, download, forgetDownload, indexOf, openRecite, pagesOf, removeKept, resumeDownload, stopDownload, useRecite, type Job } from './files';
import { changeHow, listen, pause, resume, step, useListening } from './listen';

type Hear = Prefs['hear'];
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];
const LOOPS = [['none', 'لا يكرر'], ['ayah', 'كل آية'], ['passage', 'المقطع كله']] as const;
const GAPS = [[0, 'بلا فاصل'], [1, 'بقدر الآية'], [2, 'بقدرها مرتين']] as const;
const TIMES = REP_STEPS.filter((n) => n !== 1);
const speed = (n: number) => `${ar(String(n).replace('.', '٫'))}×`;
const again = (h: Hear) => (h.loop === 'none' ? 'لا تكرار' : `${h.loop === 'ayah' ? 'الآية' : 'المقطع'} ${h.n ? nTimes(h.n) : 'بلا حد'}`);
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

/** A word pressed while the listening bar is open: the reciter recites from its ayah, in the student's settings. */
export function listenFrom(a: number, b: number, g: number): void {
  const hear = useHifz.getState().prefs.hear;
  const r = current(hear.who);
  if (r) void listen(r, a, b, Math.min(b, Math.max(a, g)), hear);
}

/** Under the text: the ayah before and after, listening, and three of the settings. */
export function ListenBar({ a, b, from }: { a: number; b: number; /** Where the student is now. */ from: number }) {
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
        {([['القارئ', r.name, 'who'], ['التكرار', again(hear), 'how'], ['السرعة', speed(hear.speed), 'how']] as const).map(([t, v, what]) => (
          <Pressable key={t} onPress={() => setOpen(what)} accessibilityRole="button" accessibilityLabel={`${t}: ${v}`} style={({ pressed }) => [st.pill, t === 'السرعة' && { flex: 0.7 }, pressed && { opacity: 0.75 }]}>
            <Mut size={11.5} style={{ lineHeight: 16 }}>{t}</Mut>
            <Fit size={13} weight="semibold" color={C.primaryTeal} numberOfLines={1} style={{ lineHeight: 20 }}>{v}</Fit>
          </Pressable>
        ))}
      </View>
      <Sheet open={open === 'who'} onClose={() => setOpen(null)} title="اختر القارئ">
        <Reciters now={r} pages={pagesOf(a, b)} onPick={(who) => { setHear({ who }); setOpen(null); }} />
      </Sheet>
      <Sheet open={open === 'how'} onClose={() => setOpen(null)} title="تلاوة القارئ" foot={<Btn t="تم" onPress={() => setOpen(null)} />}>
        <HearSettings />
        <Get r={r} pages={pagesOf(a, b)} what="هذا المقطع" />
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

export function HearSettings() {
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
      <Seg L={LOOPS} v={hear.loop} onPick={(loop) => setHear({ loop })} />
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
/** In the settings: choose a part, or the whole; and what each reciter takes. */
export function Downloads() {
  const r = useReciter();
  const catalog = useRecite((x) => x.catalog);
  const kept = useRecite((x) => x.kept);
  const [by, setBy] = useState<'juz' | 'sura' | 'all'>('juz');
  const [juz, setJuz] = useState(29);
  const [sura, setSura] = useState(0);
  if (!r) return null;
  const [a, b] = by === 'juz' ? juzSeg(juz + 1) : by === 'sura' ? suraSeg(sura) : [0, 6235];
  const here = Object.entries(kept).filter(([, L]) => L.size);
  return (
    <>
      <Mut>{`تنزيل تلاوة ${r.name}`}</Mut>
      <Seg L={[['juz', 'جزء'], ['sura', 'سورة'], ['all', 'المصحف كله']] as const} v={by} onPick={setBy} />
      {by === 'juz' ? <Select hideLabel label="الجزء" n={30} v={juz} text={(i) => `الجزء ${ar(i + 1)}`} onPick={setJuz} />
      : by === 'sura' ? <Select hideLabel label="السورة" n={SURAS.length} v={sura} text={(i) => `${suraName(i)} (${ar(ayahCount(i))})`} onPick={setSura} /> : null}
      {by === 'all' ? null : <Mut size={12.5}>{pagesText(a, b)}</Mut>}
      <Get r={r} pages={pagesOf(a, b)} what={by === 'juz' ? `الجزء ${ar(juz + 1)}` : by === 'sura' ? `سورة ${suraName(sura)}` : 'المصحف كله'} />
      {here.map(([id, L]) => {
        const who = catalog?.reciters.find((x) => x.id === id);
        return (
          <View key={id} style={st.row}>
            <View style={{ flex: 1 }}>
              <Txt size={14} weight="medium" style={{ lineHeight: 22 }}>{who?.name ?? 'قارئ لم يعد متاحًا'}</Txt>
              <Mut size={12.5}>{`${ar(L.size)} من ${ar(604)} صفحة${who ? ` · ${mb(bytesOf(who, [...L]))} م.ب` : ''}`}</Mut>
            </View>
            <Link bad t="احذفها كلها" onPress={() => { const was = [...L]; removeKept(id); say('حُذفت التلاوة من الهاتف', who ? 'أعد تنزيلها' : undefined, who ? () => download(id, was) : undefined); }} />
          </View>
        );
      })}
    </>
  );
}
export const hearText = (h: Hear, r: Reciter | null): string => [r?.name, again(h), h.speed === 1 ? '' : speed(h.speed)].filter(Boolean).join(' · ');

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.primaryTeal, alignItems: 'center', justifyContent: 'center' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  pill: { flex: 1, minHeight: 46, borderRadius: 13, backgroundColor: C.surfaceInset, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
