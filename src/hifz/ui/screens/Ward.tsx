/** «الورد اليومي»: two questions and the result; every other setting is one press away. */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import type { Wird } from '../../engine/plan';
import { suraOf, suraStart } from '../../engine/quran';
import { faces, some } from '../../engine/segs';
import * as w from '../../model/wird';
import { amount, ar, ayahCount, everyDays, nAyat, nDays, nFaces, nJuz, nOf, nTime, passages, planMinutes, suraName, weekdaysText } from '../../model/words';
import { say, setPrefs, useHifz } from '../../store';
import { home, leave } from '../go';
import { Btn, C, Card, DayPick, Fold, H3, Head, Hint, Ic, Li, Line, Link, Mut, P, Page, Row, Seg, Select, Sheet, Step, Tag, Tog, Two, useBack, useFolds, type Icon } from '../kit';
import { itemName, KIND } from '../names';
import { saveWird } from '../ward';

const MODES: [w.Mode, Icon][] = [['both', 'book-open'], ['rev', 'rotate-ccw'], ['new', 'plus']];
const place = (g: number | null) => (g === null ? 'لم يُحدد' : `${suraName(suraOf(g))} ${ar(nOf(g))}`);
const newAmount = (r: Wird) => (r.nw.unit === 'pages' ? nFaces(r.nw.amt) : nAyat(r.nw.amt));

export default function Ward() {
  const { st, events } = useHifz();
  const had = w.wirdOn(st.rv);
  const [r, setR] = useState<Wird>(() => (had ? st.rv : w.template(st, st.rv, w.guessMode(st, events.some((e) => !e.deleted && e.kind === 'new')), 'mid')));
  /** The settings as they were when the details opened: back leaves them so. */
  const [was, setWas] = useState<Wird | null>(null);
  const [pos, setPos] = useState<{ s: number; n: number } | null>(null);
  const same = (x: Wird, y: Wird) => JSON.stringify(x) === JSON.stringify(y);
  const back = () => {
    if (was) {
      if (!same(r, was)) say('بقي كل شيء كما كان');
      setR(was);
      return setWas(null);
    }
    if (had && !same(r, st.rv)) say('بقي كل شيء كما كان');
    leave();
  };
  useBack(back);
  const stop = () => {
    const off = { ...st.rv, nw: { ...st.rv.nw, on: false }, near: { ...st.rv.near, on: false }, far: { ...st.rv.far, on: false } };
    setPrefs({ noOffer: true });
    void saveWird(off, 'أُوقف الورد اليومي، وبقي محفوظك').then(leave, () => {});
  };
  const save = () => {
    if (!w.wirdOn(r)) return stop();
    void saveWird(r, had ? 'حُفظ التغيير' : 'اعتُمد وردك اليومي').then(() => (had ? leave() : home()), () => {});
  };
  const openPlace = () => {
    const g = r.pos ?? w.inferPosition(st, r.dir) ?? suraStart(77);
    setPos({ s: suraOf(g), n: nOf(g) });
  };
  const x = { r, setR, openPlace };
  return (
    <View style={{ flex: 1 }}>
      {was ? (
        <Page key="details" head={<Head title="ضبط التفاصيل" onBack={back} />} foot={<Btn big t={had ? 'حفظ التغيير' : 'تم'} onPress={() => (had ? save() : setWas(null))} />}><Details {...x} /></Page>
      ) : (
        <Page key="main" head={<Head title="الورد اليومي" onBack={back} />} foot={<><Btn big off={!w.wirdOn(r)} t={had ? 'حفظ التغيير' : 'اعتمد هذا الورد'} onPress={save} />{had ? <Link t="أوقف الورد اليومي" onPress={stop} /> : null}</>}>
          <Main {...x} onDetails={() => setWas(r)} />
        </Page>
      )}
      <Sheet open={!!pos} onClose={() => setPos(null)} title="آخر ما حفظته" foot={pos ? (
        <>
          <Btn big t="اختيار" onPress={() => { setR({ ...r, pos: suraStart(pos.s) + pos.n - 1 }); setPos(null); }} />
          {r.pos === null ? null : <Link t="بلا موضع محدد" onPress={() => { setR({ ...r, pos: null }); setPos(null); }} />}
        </>
      ) : null}>
        <Mut>آخر آية أتممت حفظها. يبدأ الجديد بعدها.</Mut>
        {pos ? (
          <Two>
            <Select label="السورة" n={114} v={pos.s} text={(i) => `${ar(i + 1)}. ${suraName(i)}`} onPick={(i) => setPos({ s: i, n: ayahCount(i) })} />
            <Select label="الآية" n={ayahCount(pos.s)} v={pos.n - 1} text={(i) => ar(i + 1)} onPick={(i) => setPos({ ...pos, n: i + 1 })} />
          </Two>
        ) : null}
      </Sheet>
    </View>
  );
}
type Part = { r: Wird; setR: (r: Wird) => void; openPlace: () => void };

const Amount = ({ k, t, d, v, onStep }: { k: 'new' | 'near' | 'far'; t: string; d: string; v: string; onStep: (by: 1 | -1) => void }) => (
  <View style={s.amount}>
    <View style={[s.sw, { backgroundColor: KIND[k].bg }]} />
    <View style={{ flex: 1 }}><Txt size={15.5} weight="semibold">{t}</Txt><Mut size={12.5}>{d}</Mut></View>
    <Step name={t} v={v} onStep={onStep} />
  </View>
);
const PlaceRow = ({ g, onPress }: { g: number | null; onPress: () => void }) => (
  <Li t="آخر ما حفظته" d={place(g)} onPress={onPress} end={<Tag t="تغيير" />} />
);

function Main({ r, setR, openPlace, onDetails }: Part & { onDetails: () => void }) {
  const st = useHifz((x) => x.st);
  const all = w.allKept(st);
  const m = w.modeOf(r);
  const { near, far } = useMemo(() => w.poolsWith(st, r), [st, r]);
  const [np, fp] = [faces(near), faces(far)];
  const na = w.nearSet(r.near);
  const fa = r.far.mode === 'fixed' ? r.far.amt : w.farNow(r.far, far);
  return (
    <>
      {all ? null : (
        <>
          <H3>ماذا تريد كل يوم؟</H3>
          <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
            {MODES.map(([k, icon]) => (
              <Pressable key={k} onPress={() => setR(w.template(st, r, k, w.levelOf(st, r) ?? 'mid'))} accessibilityRole="radio" accessibilityLabel={w.MODE_NAMES[k]} accessibilityState={{ checked: m === k }} style={[s.mode, m === k && { backgroundColor: C.primaryTeal, borderColor: C.primaryTeal }]}>
                <Ic name={icon} color={m === k ? C.accentBrass : C.primaryTeal} />
                <Txt size={14} weight={m === k ? 'semibold' : 'medium'} align="center" color={m === k ? C.onTealPrimary : C.textInk} style={{ alignSelf: 'stretch', lineHeight: 21 }}>{w.MODE_NAMES[k]}</Txt>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <H3>كم المقدار؟</H3>
      <Seg L={(['lo', 'mid', 'hi'] as const).map((l) => [l, w.LEVEL_NAMES[l]] as const)} v={w.levelOf(st, r)} onPick={(l) => setR(w.template(st, r, m, l))} />
      <Card style={{ paddingVertical: 4, gap: 0 }}>
        {r.nw.on && !all ? <Amount k="new" t="الجديد" d={weekdaysText(r.nw.wd)} v={newAmount(r)} onStep={(by) => setR(w.setNewAmount(r, by))} /> : null}
        {r.near.on ? <Amount k="near" t="القريب" d={np < 0.2 ? 'يبدأ بعد أول حفظ' : np < na - 0.5 ? `عندك ${nFaces(np)} فقط، فتكفيك` : `آخر ${nFaces(np)}، كل ${everyDays(Math.ceil(np / na - 0.05))}`} v={nFaces(na)} onStep={(by) => setR(w.setNearAmount(r, by))} /> : null}
        {r.far.on ? <Amount k="far" t={all || !r.near.on ? 'المراجعة' : 'البعيد'} d={fp < 0.2 ? 'لا شيء الآن' : fp < fa - 0.5 ? `عندك ${nFaces(fp)} فقط، فتكفيك` : `${nFaces(fp)}، في نحو ${nDays(Math.ceil(fp / Math.max(1, fa)))}`} v={nFaces(fa)} onStep={(by) => setR(w.setFarAmount(st, r, by))} /> : null}
      </Card>
      {!all && m !== 'rev' && w.anyKept(st) ? <PlaceRow g={r.pos ?? w.inferPosition(st, r.dir)} onPress={openPlace} /> : null}
      <Preview r={r} />
      <Li icon="sliders" t="ضبط التفاصيل" d="الأيام، والاتجاه، ونطاق القريب، والحد الأعلى" onPress={onDetails} />
      <Mut>هذه مقادير مقترحة تعدّلها كما تشاء، وليست قاعدة ملزمة.</Mut>
    </>
  );
}

function Preview({ r }: { r: Wird }) {
  const { st, day, docs } = useHifz();
  const { items } = useMemo(() => w.previewDay(st, r, day), [st, r, day]);
  const min = planMinutes(items);
  return (
    <>
      <Card>
        <H3>هكذا يكون ورد اليوم</H3>
        {items.map((x) => <Line key={x.key} sw={KIND[x.k].bg} t={itemName(x, docs, r)} sub={passages(x.segs)} v={amount(x.w, x.n)} />)}
        <Mut>{items.length ? `المجموع نحو ${nTime(min)}.${!w.anyKept(st) && r.near.on ? ' وتبدأ المراجعة من نفسها بعد أول حفظ.' : ''}` : 'لا شيء اليوم.'}</Mut>
      </Card>
      {min > 90 ? <Hint icon="alert-circle" t="هذا كثير ليوم واحد. اختر «خفيف»، أو أنقص أحد المقادير." /> : null}
    </>
  );
}

/** Every setting, in sections of which one is open; each title says its value. */
function Details({ r, setR, openPlace }: Part) {
  const st = useHifz((x) => x.st);
  const folds = useFolds();
  const all = w.allKept(st);
  const { near, far } = useMemo(() => w.poolsWith(st, r), [st, r]);
  const np = faces(near);
  const fa = w.farNow(r.far, far);
  const off = 'متوقف';
  return (
    <>
      {all ? null : (
        <>
          <Fold t="الحفظ الجديد" d={r.nw.on ? `${newAmount(r)}، ${weekdaysText(r.nw.wd)}` : off} {...folds.is('new')}>{() => (
            <>
              <Tog on={r.nw.on} t="أحفظ جديدًا" onToggle={() => setR({ ...r, nw: { ...r.nw, on: !r.nw.on } })} />
              {r.nw.on ? (
                <>
                  <Seg L={[['ayat', 'آيات'], ['pages', 'أوجه']]} v={r.nw.unit} onPick={(unit) => setR({ ...r, nw: { ...r.nw, unit, amt: unit === 'pages' ? 1 : 5 } })} />
                  <Row t="في اليوم"><Step name="الجديد" v={newAmount(r)} onStep={(by) => setR(w.setNewAmount(r, by))} /></Row>
                  <DayPick L={r.nw.wd} onPick={(d) => setR({ ...r, nw: { ...r.nw, wd: w.toggleDay(r.nw.wd, d) } })} />
                </>
              ) : null}
            </>
          )}</Fold>
          <Fold t="مراجعة القريب" d={r.near.on ? `${nFaces(w.nearSet(r.near))} يوميًا من آخر ${nFaces(r.near.n)}` : off} {...folds.is('near')}>{() => (
            <>
              <Tog on={r.near.on} t="أراجع ما حفظته قريبًا" onToggle={() => setR({ ...r, near: { ...r.near, on: !r.near.on }, pos: r.near.on ? r.pos : (r.pos ?? w.inferPosition(st, r.dir)) })} />
              {r.near.on ? (
                <>
                  <Row t="القريب هو آخر"><Step name="نطاق القريب" v={nFaces(r.near.n)} onStep={(by) => setR(w.setWindow(r, by))} /></Row>
                  <Mut>كيف تقسّمه؟ اختر طريقة، والأخرى تُحسب منها.</Mut>
                  <Seg L={[['amt', 'بمقدار يومي'], ['days', 'بعدد الأيام']]} v={r.near.by === 'amt' ? 'amt' : 'days'} onPick={(by) => setR(w.setNearBy(r, by))} />
                  {r.near.by === 'amt' ? (
                    <><Row t="في اليوم"><Step name="مقدار القريب" v={nFaces(w.nearSet(r.near))} onStep={(by) => setR(w.setNearAmount(r, by))} /></Row><Mut>{`فتمر على القريب كله كل ${everyDays(w.nearDays(r.near))}.`}</Mut></>
                  ) : (
                    <><Row t="أمرّ عليه كله كل"><Step name="أيام القريب" v={everyDays(r.near.k)} onStep={(by) => setR(w.setNearDays(r, by))} /></Row><Mut>{`أي نحو ${nFaces(w.nearSet(r.near))} في اليوم.`}</Mut></>
                  )}
                  <Mut>{r.pos === null ? 'حدد آخر ما حفظته أولًا.' : np > 0.2 ? `عندك الآن: ${passages(near)}، ${nFaces(np)}. ورد اليوم منه ${nFaces(w.nearNow(r.near, near))}.${np < r.near.n - 1 ? ' توقف عند أول فجوة في محفوظك.' : ''}` : 'لا محفوظ ملاصقًا لموضعك بعد.'}</Mut>
                </>
              ) : null}
            </>
          )}</Fold>
        </>
      )}
      <Fold t={all ? 'مراجعة المحفوظ' : 'مراجعة البعيد'} d={r.far.on ? (some(far) ? `${nFaces(fa)} يوميًا` : 'لا شيء الآن') : off} {...folds.is('far')}>{() => (
        <>
          <Tog on={r.far.on} t={all ? 'أراجع مقدارًا كل يوم' : 'أراجع محفوظي القديم'} onToggle={() => setR({ ...r, far: { ...r.far, on: !r.far.on } })} />
          {r.far.on ? (
            <>
              <Seg L={[['grow', 'يزيد مع محفوظي'], ['fixed', 'مقدار ثابت']]} v={r.far.mode} onPick={(mode) => setR({ ...r, far: { ...r.far, mode } })} />
              {r.far.mode === 'grow' ? (
                <Row t="جزء يوميًا لكل"><Step name="الأجزاء" v={nJuz(r.far.per)} onStep={(by) => setR(w.setFarPer(r, by))} /></Row>
              ) : (
                <Row t="في اليوم"><Step name="مقدار المراجعة" v={nFaces(r.far.amt)} onStep={(by) => setR(w.setFarAmount(st, r, by))} /></Row>
              )}
              <Tog on={!!r.far.cap} t="حد أعلى في اليوم" onToggle={() => setR({ ...r, far: { ...r.far, cap: r.far.cap ? 0 : 20 } })} />
              {r.far.cap ? <Row t="لا يزيد عن"><Step name="الحد الأعلى" v={nFaces(r.far.cap)} onStep={(by) => setR(w.setFarCap(r, by))} /></Row> : null}
              <Mut>{(some(far) ? `عندك هنا ${nFaces(faces(far))}، وتمر عليها كلها في نحو ${nDays(Math.ceil(faces(far) / Math.max(1, fa)))}.` : 'لا يوجد بعيد الآن.') + (st.cycles.some((c) => c.on && !c.end && !c.dup) ? ' ما تشمله دوراتك لا يدخل هنا، فلا يتكرر.' : '')}</Mut>
            </>
          ) : null}
        </>
      )}</Fold>
      {r.near.on || r.far.on ? <Fold t="أيام المراجعة" d={weekdaysText(r.wd)} {...folds.is('wd')}>{() => <DayPick L={r.wd} onPick={(d) => setR({ ...r, wd: w.toggleDay(r.wd, d) })} />}</Fold> : null}
      {all ? null : (
        <Fold t="موضعك واتجاه حفظك" d={place(r.pos)} {...folds.is('dir')}>{() => (
          <>
            <PlaceRow g={r.pos} onPress={openPlace} />
            <P>اتجاه حفظك</P>
            <View style={{ gap: 4 }} accessibilityRole="radiogroup">
              {(['juz', 'sura', 'fwd'] as const).map((d) => (
                <Pressable key={d} onPress={() => setR({ ...r, dir: d })} accessibilityRole="radio" accessibilityLabel={w.DIRECTION_NAMES[d]} accessibilityState={{ checked: r.dir === d }} style={[s.dir, r.dir === d && { backgroundColor: C.picked }]}>
                  <Txt size={14.5} style={{ flex: 1, lineHeight: 23 }}>{w.DIRECTION_NAMES[d]}</Txt>{r.dir === d ? <Ic name="check" size={17} /> : null}
                </Pressable>
              ))}
            </View>
          </>
        )}</Fold>
      )}
      <Preview r={r} />
      <Mut>هذه طريقة لتنظيم المراجعة، وليست معيارًا للإتقان ولا قاعدة ملزمة.</Mut>
    </>
  );
}

const s = StyleSheet.create({
  mode: { flex: 1, minHeight: 84, borderRadius: 16, borderWidth: 1.5, borderColor: C.borderSand2, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 4 },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 62 },
  sw: { width: 12, height: 12, borderRadius: 4 },
  dir: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: C.borderSand2 },
});
