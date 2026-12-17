/** A review cycle or «سرد المحفوظ»: made in two questions, seen with what is left of it, edited without losing what was done. */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';

import { newId } from '../../engine/events';
import { cycleLeft, isLive, keptOf, unitsOf, type CycleUnit } from '../../engine/plan';
import { weekday } from '../../engine/quran';
import { faces, minus, size, some } from '../../engine/segs';
import * as cy from '../../model/cycles';
import { toggleDay, UNITS } from '../../model/wird';
import { amount, ar, cnt, dayDate, dayName, EVERY_DAY, nAyat, nDaysNom, passages, weekdaysText, when } from '../../model/words';
import { act, actWithUndo, changeToday, say, setDoc, useHifz } from '../../store';
import { home, itemMark, leave, openSession, to } from '../go';
import { DayField } from '../Calendar';
import { Bar, Btn, C, Card, Chips, DayPick, Field, Fold, H3, Head, Hint, Line, Link, Mut, P, Page, Row, Seg, Step, Tog, Two, useBack, useFolds } from '../kit';
import { Multi, Tray } from '../Multi';
import { cycleDoc } from '../names';

const nRuns = (n: number) => cnt(n, 'مرة واحدة', 'مرتان', 'مرات', 'مرة');

// ── One cycle ──
export function CycleView() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { st, docs, day, plan, today, resume } = useHifz();
  const folds = useFolds();
  const c = st.cycles.find((x) => x.id === id);
  const doc = cycleDoc(docs, id);
  const rows = useMemo(() => (c ? cy.cycleRows(st, c, day) : []), [st, c, day]);
  const gone = !c || !doc;
  useEffect(() => {
    if (gone) leave(); // deleted, or its making was taken back
  }, [gone]);
  if (!c || !doc) return null;
  const [done, all] = cy.cycleCount(st, c);
  const next = rows.find((r) => r.d !== null);
  const item = plan.items.find((x) => x.key === `c:${c.id}`);
  const runs = (doc.runs ?? 0) + c.runs;
  const write = (body: typeof doc | null, said: string) => actWithUndo(setDoc('cycle', c.id, body), said).catch(() => {});
  const turn = () => void write(c.on ? cy.pause(doc) : cy.resume(doc), c.on ? 'أُوقفت الدورة. تستأنفها متى شئت' : 'استُؤنفت من حيث توقفت');
  const again = () => void write(cy.restart(st, doc, c.runs, day), 'بدأت الدورة من أولها');
  const onDay = c.wd.includes(weekday(day)) && day >= c.start;
  return (
    <Page bar head={<Head title={c.name} onBack={leave} />}>
      <Card>
        <Bar f={all ? done / all : 0} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 }}>
          <Txt size={15.5} weight="semibold">{`أنجزت ${ar(done)} من ${ar(all)}`}</Txt>
          <Mut>{cy.cycleState(st, c, day)}</Mut>
        </View>
        <Mut>{cy.cycleLine(c, !!doc.sard) + (runs ? ` · أُتمت ${nRuns(runs)}` : '')}</Mut>
      </Card>
      {c.end ? <Btn big t="أعدها بالتوزيع نفسه" onPress={again} />
        : !c.on ? <Btn big t="استئناف الدورة" onPress={turn} />
        : item ? <Btn big t={doc.how === 'test' ? 'سمّع ورد اليوم' : 'راجع ورد اليوم'} onPress={() => openSession(resume?.src === item.key ? resume : itemMark(item))} />
        : (
          <>
            <P align="center">{c.hit === day ? 'أتممت ورد اليوم من هذه الدورة.' : today.skip.includes(`c:${c.id}`) ? 'أزلتها من ورد اليوم.' : onDay ? 'ورد اليوم مشمول بورد آخر، وسيُحتسب لها.' : 'ليس لها ورد اليوم.'}</P>
            {c.hit === day ? <Btn soft t="خذ الورد التالي الآن" onPress={() => changeToday((t) => ({ ...t, more: { ...t.more, [c.id]: cycleLeft(c, keptOf(st)) } }))} /> : null}
          </>
        )}
      <Fold t={doc.sard ? 'كل مرة' : 'ورد كل يوم'} d={next ? `التالي: ${passages(next.s)}` : 'اكتمل'} {...folds.is('days')}>
        {() => rows.map((r, i) => <Line key={i} dim={r.d === null} t={passages(r.s)} sub={amount(faces(r.s), size(r.s))} v={r.d === null ? 'تم' : r.d ? when(r.d, day) : 'متوقف'} />)}
      </Fold>
      <Btn soft t="تعديل" onPress={() => to('cycle-edit', { id: c.id })} />
      {isLive(c) ? <Btn soft t="إيقاف مؤقت" onPress={turn} /> : null}
      {c.end ? null : <Btn soft t="البدء من أولها" onPress={again} />}
      <Link bad t="حذف الدورة" onPress={() => void write(null, 'حُذفت الدورة، وبقي سجل مراجعاتك')} />
    </Page>
  );
}

// ── Making and editing ──
const DAYS = [7, 10, 15, 30];
export function CycleEdit() {
  const x = useLocalSearchParams<{ id?: string; sard?: string }>();
  const { st, docs, day } = useHifz();
  const [d, setD] = useState<cy.Draft>(() => {
    const c = x.id ? st.cycles.find((y) => y.id === x.id) : undefined;
    const doc = x.id ? cycleDoc(docs, x.id) : null;
    return c && doc ? cy.editDraft(st, c, doc, day) : cy.newDraft(st, day, x.sard === '1');
  });
  const [preview, setPreview] = useState(false);
  const [open, setOpen] = useState(-1);
  const folds = useFolds();
  const set = (y: Partial<cy.Draft>) => setD((was) => ({ ...was, ...y }));
  const ranges = useMemo(() => cy.draftRanges(st, d), [st, d]);
  const shares = useMemo(() => cy.draftShares(st, d), [st, d]);
  const units = useMemo(() => cy.draftUnits(st, d), [st, d]);
  const outside = size(minus(ranges, keptOf(st)));
  const ok = some(ranges) && shares.length > 0 && d.wd.length > 0;
  const dates = useMemo(() => (ok ? cy.draftDates(d, shares.length, day) : []), [ok, d, shares, day]);
  const end = dates[dates.length - 1];
  const back = () => {
    if (preview) return setPreview(false);
    if (d.id) say('بقي كل شيء كما كان');
    leave();
  };
  useBack(back);
  const save = () => {
    const id = d.id || newId();
    void act(setDoc('cycle', id, cy.docOf(st, d))).then((undo) => {
      const takeBack = () => void act(undo).then(() => say('أُعيد كما كان'), () => {});
      if (d.id) {
        leave();
        return say('حُفظ التعديل، وبقي ما أنجزته', 'تراجع', takeBack);
      }
      home(dates[0] === day ? 'now' : 'plans');
      say((d.sard ? 'اعتُمد السرد' : 'اعتُمدت الدورة') + (dates[0] === day ? '، وهو ضمن ورد اليوم' : `، ويبدأ ${when(dates[0], day)}`), 'تراجع', takeBack);
    }, () => {});
  };
  const okText = d.id ? 'حفظ التعديل' : d.sard ? 'اعتمد السرد' : 'ابدأ الدورة';

  if (preview && ok) {
    const w = shares.map(faces);
    const max = Math.max(...w);
    return (
      <Page key="preview" head={<Head title={d.sard ? 'كل مرة' : 'ورد كل يوم'} sub={`تكتمل ${dayName(end)} ${dayDate(end)}`} onBack={back} />} foot={<Btn big t={okText} onPress={save} />}>
        <Mut>{(shares.length > 1 ? 'المس يومًا لتنقل منه إلى اليوم الذي يليه. ' : '') + 'إن فاتك يوم تأخر الموعد فقط، ولم يتراكم عليك شيء.'}</Mut>
        {shares.map((s, i) => (
          <Card key={i} style={{ paddingVertical: 8 }}>
            <Pressable onPress={() => setOpen(open === i ? -1 : i)} accessibilityRole="button" accessibilityLabel={`${dayName(dates[i])}، ${dayDate(dates[i])}: ${passages(s)}، ${amount(w[i], size(s))}`} accessibilityState={{ expanded: open === i }} style={{ gap: 5, minHeight: 60, justifyContent: 'center' }}>
              <View style={{ flexDirection: 'row', gap: 8 }}><Mut style={{ flex: 1 }}>{`${dayName(dates[i])}، ${dayDate(dates[i])}`}</Mut><Mut>{amount(w[i], size(s))}</Mut></View>
              <Txt size={15.5} weight="semibold">{passages(s)}</Txt>
              <Bar f={w[i] / max} />
            </Pressable>
            {open === i && i < shares.length - 1 ? (
              <Two>
                <Btn soft t="أخّر آخره يومًا" off={unitsOf(s, d.unit).length < 2} onPress={() => setD(cy.move(st, d, i, -1))} />
                <Btn soft t="قدّم أول التالي" onPress={() => { const n = cy.move(st, d, i, 1); if (n.moved && n.moved.shares.length < shares.length) say('صار التوزيع أقصر بيوم'); setD(n); }} />
              </Two>
            ) : null}
          </Card>
        ))}
      </Page>
    );
  }

  const step = d.unit === 'ayat' ? 5 : 1;
  const amountRow = (t: string) => <Row t={t}><Step name="المقدار" v={UNITS[d.unit].count(d.amt)} onStep={(by) => set({ amt: Math.min(step * 60, Math.max(step, d.amt + by * step)) })} /></Row>;
  const pickUnit = (L: CycleUnit[]) => <Seg L={L.map((u) => [u, UNITS[u].name] as const)} v={d.unit} onPick={(unit) => set({ unit, amt: cy.FIRST_AMOUNT[unit] })} />;
  const more = (
    <>
      <DayField label="تبدأ في" v={Math.max(day, d.start)} min={day} today={day} onPick={(start) => set({ start })} />
      <Tog on={d.dup} t={d.sard ? 'مستقل عن وردي' : 'اسمح بتكرار المقطع في اليوم نفسه'} d={d.sard ? 'يُضاف إلى وردك ولا ينقص منه. بإيقافه يتولى السرد مراجعة هذا المحفوظ بدل البعيد' : 'دونه لا يُطلب المقطع مرتين في يوم واحد'} onToggle={() => set({ dup: !d.dup })} />
      <Field label={d.sard ? 'اسم السرد' : 'اسم الدورة'} placeholder={cy.autoName(st, d)} v={d.name} onChange={(name) => set({ name })} max={40} />
    </>
  );
  return (
    <Page
      key="edit"
      head={<Head title={(d.id ? 'تعديل ' : '') + (d.sard ? 'سرد المحفوظ' : d.id ? 'الدورة' : 'دورة مراجعة')} onBack={back} />}
      foot={
        <>
          {ok ? (
            <Txt size={14.5} align="center" accessibilityLiveRegion="polite"><Txt size={15} weight="semibold">{`${cy.sizesText(shares)} ${d.sard ? 'في كل مرة' : 'في اليوم'}`}</Txt>{` · ${d.sard ? `${nRuns(shares.length)}، ` : ''}تكتمل ${dayName(end)} ${dayDate(end)}`}</Txt>
          ) : <Mut align="center">{!d.wd.length ? 'اختر يومًا واحدًا على الأقل' : d.sard ? 'اختر ما تسرده' : 'اختر ما تراجعه'}</Mut>}
          <Btn big off={!ok} t={okText} onPress={save} />
          {ok ? <Link t={`عرض ${d.sard ? 'كل مرة' : 'ورد كل يوم'} وتعديله`} onPress={() => { setOpen(-1); setPreview(true); }} /> : null}
        </>
      }
    >
      {d.sard && !d.id ? <P>تسمّع محفوظك مقدارًا بعد مقدار في أيام تختارها، حتى تمر عليه كله.</P> : null}
      <H3>{`ماذا ${d.sard ? 'تسرد' : 'تراجع'}؟`}</H3>
      {d.id ? null : <Seg L={[['all', 'كل محفوظي'], ...(st.rv.pos === null || d.sard ? [] : ([['far', 'البعيد فقط']] as const)), ['pick', 'أختار']] as readonly (readonly [cy.Draft['sc'], string])[]} v={d.sc} onPick={(sc) => set({ sc })} />}
      {d.sc === 'pick' ? <Card><Multi o={d.ow} onChange={(f) => setD((was) => ({ ...was, ow: f(was.ow) }))} /><Tray o={d.ow} onChange={(f) => setD((was) => ({ ...was, ow: f(was.ow) }))} /></Card> : null}
      {outside ? <Mut>{`منها ${nAyat(outside)} ليست في محفوظك المسجل.`}</Mut> : null}
      {d.sc !== 'pick' && !some(ranges) ? <Mut>لا محفوظ هنا بعد. اضغط «أختار».</Mut> : null}
      {d.sard ? (
        <>
          <H3>كم في كل مرة؟</H3>
          {pickUnit(['pages', 'hizb', 'juz'])}
          {amountRow('المقدار')}
          <H3>في أي أيام؟</H3>
          <Chips L={[[5, 'كل جمعة'], [6, 'كل سبت'], [-1, 'كل يوم']]} on={(k) => (k < 0 ? d.wd.length === 7 : d.wd.length === 1 && d.wd[0] === k)} onPick={(k) => set({ wd: k < 0 ? EVERY_DAY : [k] })} />
          <DayPick L={d.wd} onPick={(v) => set({ wd: toggleDay(d.wd, v) })} />
          <Tog on={d.rep} t="أعده من أوله بعد اكتماله" onToggle={() => set({ rep: !d.rep })} />
          <H3>كيف تسرده؟</H3>
          <Seg L={[['test', 'تسميعًا'], ['review', 'قراءةً']]} v={d.how} onPick={(how) => set({ how })} />
          <Fold t="خيارات أخرى" d={d.dup ? 'مستقل عن وردك' : 'بدل البعيد'} {...folds.is('more')}>{() => more}</Fold>
        </>
      ) : (
        <>
          {d.mode === 'days' ? (
            <>
              <H3>في كم يومًا؟</H3>
              <Seg L={DAYS.map((n) => [n, nDaysNom(n)] as const)} v={d.days} onPick={(days) => set({ days })} />
              <Row t={DAYS.includes(d.days) ? 'أو عدد آخر' : 'عدد الأيام'}><Step name="الأيام" v={nDaysNom(d.days)} onStep={(by) => set({ days: Math.min(365, Math.max(1, d.days + by)) })} /></Row>
              {units && d.days > units ? <Hint t={`ما اخترته ${UNITS[d.unit].count(units)} فقط، فتكون الدورة ${nDaysNom(units)}.`} /> : null}
            </>
          ) : <><H3>كم في اليوم؟</H3>{amountRow('في اليوم')}</>}
          <Fold t="خيارات أخرى" d={[d.mode === 'amount' ? 'بمقدار اليوم' : '', UNITS[d.unit].name, weekdaysText(d.wd), d.rep ? 'تعيد نفسها' : 'مرة واحدة'].filter(Boolean).join(' · ')} {...folds.is('more')}>{() => (
            <>
              <Mut>التقسيم</Mut>
              <Seg L={[['days', 'بعدد الأيام'], ['amount', 'بمقدار اليوم']]} v={d.mode} onPick={(mode) => set({ mode })} />
              {pickUnit(['ayat', 'pages', 'hizb', 'juz'])}
              <Mut>أيام المراجعة</Mut>
              <DayPick L={d.wd} onPick={(v) => set({ wd: toggleDay(d.wd, v) })} />
              <Tog on={d.rep} t="تعيد نفسها بعد اكتمالها" onToggle={() => set({ rep: !d.rep })} />
              {more}
            </>
          )}</Fold>
        </>
      )}
      <View style={{ height: 4, backgroundColor: C.bgSand }} />
    </Page>
  );
}
