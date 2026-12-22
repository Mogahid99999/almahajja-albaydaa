/** «خططي» (prototype: f.js plans): what the student set up, then what can be added, said by its purpose. */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import { newId, type DateDoc } from '../../engine/events';
import { isLive, project, type PlanKind } from '../../engine/plan';
import { some } from '../../engine/segs';
import { cycleCount, cycleState } from '../../model/cycles';
import { goalState, goalTitle, goalWhen } from '../../model/goals';
import { farNow, nearNow, poolsWith, wirdOn } from '../../model/wird';
import { ar, dayDate, dayName, nAyat, nDays, nFaces, passage, when } from '../../model/words';
import { actWithUndo, goalsOf, setDoc, useHifz } from '../../store';
import { askPick, to } from '../go';
import { DayField } from '../Calendar';
import { Btn, C, Chips, Fold, H3, Ic, Li, Link, Mut, P, Ring, Sheet, Tag, useFolds } from '../kit';
import { KIND } from '../names';

/** A card with a ring: how far, its name, where it stands. */
function Counted({ now, max, t, d, dim, onPress }: { now: number; max: number; t: string; d: string; dim: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t}، ${ar(now)} من ${ar(max)}، ${d}`} style={({ pressed }) => [s.counted, dim && { opacity: 0.6 }, pressed && { opacity: 0.75 }]}>
      <Ring f={max ? now / max : 0}>
        <Txt size={15} weight="semibold" style={{ lineHeight: 19 }}>{ar(now)}</Txt>
        <Txt size={11} color={C.textMuted} style={{ lineHeight: 15 }}>{`من ${ar(max)}`}</Txt>
      </Ring>
      <View style={{ flex: 1 }}><Txt size={15.5} weight="semibold" style={{ lineHeight: 25 }}>{t}</Txt><Mut>{d}</Mut></View>
      <Ic name="chevron-left" size={19} color={C.accentBrassMuted} />
    </Pressable>
  );
}
const ORDER: PlanKind[] = ['new', 'near', 'cyc', 'date', 'far'];
function Week() {
  const { st, day } = useHifz();
  const L = useMemo(() => project(st, day, 7), [st, day]);
  const max = Math.max(1, ...L.map((x) => x.w));
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 128, gap: 5 }} accessible accessibilityLabel={`الأوجه المتوقعة: ${L.map((x) => `${dayName(x.d)} ${ar(Math.round(x.w))}`).join('، ')}`}>
        {L.map((x) => (
          <View key={x.d} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <Txt size={12}>{x.w >= 0.5 ? ar(Math.round(x.w)) : ''}</Txt>
            {ORDER.map((k) => {
              const w = x.items.filter((i) => i.k === k).reduce((t, i) => t + i.w, 0);
              return w ? <View key={k} style={{ alignSelf: 'stretch', marginHorizontal: 4, height: Math.max(3, (w / max) * 74), backgroundColor: KIND[k].bg, borderRadius: 3 }} /> : null;
            })}
            <Txt size={11} numberOfLines={1} adjustsFontSizeToFit color={C.textSlate}>{x.d === day ? 'اليوم' : dayName(x.d).slice(2)}</Txt>
          </View>
        ))}
      </View>
      <Mut>عدد الأوجه المتوقع. ما يفوتك لا يتراكم، بل يكمل من حيث توقفت.</Mut>
    </>
  );
}

type Dated = { id: string; a: number; b: number; d: number };
export function Plans() {
  const { st, docs, day, events, plan } = useHifz();
  const folds = useFolds();
  const r = st.rv;
  const any = wirdOn(r);
  const goals = goalsOf(docs);
  const dates = st.sched.filter((x) => !x.done).sort((a, b) => a.d - b.d);
  const none = !any && !st.cycles.length && !goals.length && !dates.length;
  const pools = useMemo(() => poolsWith(st, st.rv), [st]);
  const [date, setDate] = useState<Dated | null>(null);
  const [gid, setGid] = useState<string | null>(null);
  const goal = goals.find((g) => g.id === gid) ?? null;
  const pickDate = () => askPick({ k: 'date', onPick: ([[a, b]]) => setDate({ id: '', a, b, d: day + 1 }) });
  const amounts: { k: PlanKind; t: string; v: string }[] = [];
  if (r.nw.on) amounts.push({ k: 'new', t: 'الجديد', v: r.nw.unit === 'pages' ? nFaces(r.nw.amt) : nAyat(r.nw.amt) });
  if (r.near.on) amounts.push({ k: 'near', t: 'القريب', v: some(pools.near) ? nFaces(nearNow(r.near, pools.near)) : 'يبدأ بعد أول حفظ' });
  if (r.far.on) amounts.push({ k: 'far', t: r.near.on ? 'البعيد' : 'المراجعة', v: some(pools.far) ? nFaces(farNow(r.far, pools.far)) : 'لا شيء الآن' });
  return (
    <>
      {none ? <P>كل ما هنا اختياري. تستطيع الحفظ والمراجعة دونه.</P> : null}
      {any ? (
        <>
          <H3>الورد اليومي</H3>
          <Pressable onPress={() => to('ward')} accessibilityRole="button" accessibilityLabel={`تعديل الورد اليومي: ${amounts.map((x) => `${x.t} ${x.v}`).join('، ')}`} style={({ pressed }) => [s.ward, pressed && { opacity: 0.75 }]}>
            <View style={{ flex: 1, gap: 4 }}>
              {amounts.map((x) => (
                <View key={x.k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[s.sw, { backgroundColor: KIND[x.k].bg }]} /><Txt size={15} weight="medium" style={{ flex: 1 }}>{x.t}</Txt><Txt size={14.5}>{x.v}</Txt>
                </View>
              ))}
            </View>
            <Tag t="تعديل" />
          </Pressable>
        </>
      ) : null}
      {st.cycles.length ? <H3>دورات المراجعة</H3> : null}
      {st.cycles.map((c) => {
        const [now, max] = cycleCount(st, c);
        return <Counted key={c.id} now={now} max={max} t={c.name} d={cycleState(st, c, day)} dim={!isLive(c)} onPress={() => to('cycle/[id]', { id: c.id })} />;
      })}
      {goals.length ? <H3>الأهداف</H3> : null}
      {goals.map((g) => {
        const x = goalState(events, st, g, day);
        return <Counted key={g.id} now={x.now} max={x.max} t={goalTitle(g)} d={`${goalWhen(g)}${g.on ? '' : ' · موقوف'}`} dim={!g.on} onPress={() => setGid(g.id)} />;
      })}
      {dates.length ? <H3>المواعيد</H3> : null}
      {dates.map((x) => (
        <Li key={x.id} icon="calendar" t={passage(x.a, x.b)} d={(x.d < day ? `متاح منذ ${dayDate(x.d)}` : when(x.d, day)) + (plan.notes.some((n) => n.key === `d:${x.id}`) ? ' · ضمن ورد اليوم' : '')} onPress={() => setDate({ id: x.id, a: x.a, b: x.b, d: Math.max(day, x.d) })} />
      ))}
      {any || st.cycles.some(isLive) ? <Fold t="أسبوعك القادم" d="كم يكون وردك في كل يوم" {...folds.is('week')}>{() => <Week />}</Fold> : null}

      <H3>{none ? 'ماذا تريد؟' : 'أضف'}</H3>
      <View>
        {any ? null : <Li icon="layers" t="مقدار كل يوم" lead="ورد يومي." d="نختار لك كل يوم ما تحفظه وتراجعه" onPress={() => to('ward')} />}
        <Li icon="repeat" t="مراجعة شيء في أيام محددة" lead="دورة." d="نقسمه على الأيام، ولها نهاية" onPress={() => to('cycle-edit')} />
        <Li icon="mic" t="سرد المحفوظ" lead="سرد." d="تسمّع محفوظك كله مقدارًا بعد مقدار" onPress={() => to('cycle-edit', { sard: '1' })} />
        <Li icon="target" t="رقم أريد بلوغه" lead="هدف." d="نعدّ إنجازك، ولا نزيد على وردك" onPress={() => to('goal')} />
        <Li icon="calendar" t="مقطع في يوم بعينه" lead="موعد." d="يظهر في ذلك اليوم مرة واحدة" onPress={pickDate} />
      </View>

      <DateSheet x={date} setX={setDate} />
      <Sheet open={!!goal} onClose={() => setGid(null)} title={goal ? goalTitle(goal) : ''} foot={goal ? <Link bad t="حذف الهدف" onPress={() => { setGid(null); void actWithUndo(setDoc('goal', goal.id, null), 'حُذف الهدف، وبقي إنجازك محفوظًا').catch(() => {}); }} /> : null}>
        {goal ? (
          <>
            <Mut>{`${goalWhen(goal)} · ${goal.on ? goalState(events, st, goal, day).text : 'موقوف'}`}</Mut>
            <Btn t="تعديل" onPress={() => { setGid(null); to('goal', { id: goal.id }); }} />
            <Btn soft t={goal.on ? 'إيقاف مؤقت' : 'استئناف'} onPress={() => { const { id, ...g } = goal; setGid(null); void actWithUndo(setDoc('goal', id, { ...g, on: !g.on }), g.on ? 'أُوقف الهدف' : 'استُؤنف الهدف').catch(() => {}); }} />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

const SOON = [0, 1, 3, 7];
function DateSheet({ x, setX }: { x: Dated | null; setX: (x: Dated | null) => void }) {
  const day = useHifz((h) => h.day);
  const write = (id: string, body: DateDoc | null, said: string) => {
    setX(null);
    void actWithUndo(setDoc('date', id, body), said).catch(() => {});
  };
  return (
    <Sheet
      open={!!x}
      onClose={() => setX(null)}
      title="متى تراجعه؟"
      foot={x ? (
        <>
          <Btn big t={x.id ? 'حفظ التعديل' : 'أضف الموعد'} onPress={() => write(x.id || newId(), { a: x.a, b: x.b, d: x.d, from: newId() }, `موعدك ${when(x.d, day)}`)} />
          {x.id ? <Link bad t="حذف الموعد" onPress={() => write(x.id, null, 'حُذف الموعد')} /> : null}
        </>
      ) : null}
    >
      {x ? (
        <>
          <Txt weight="display" size={19} color={C.primaryTeal} style={{ lineHeight: 32 }}>{passage(x.a, x.b)}</Txt>
          <Chips L={SOON.map((n) => [n, n === 0 ? 'اليوم' : n === 1 ? 'غدًا' : n === 7 ? 'بعد أسبوع' : `بعد ${nDays(n)}`] as const)} on={(n) => x.d === day + n} onPick={(n) => setX({ ...x, d: day + n })} />
          <DayField label="أو يوم آخر" v={x.d} min={day} today={day} onPick={(d) => setX({ ...x, d })} />
        </>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  counted: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 80, backgroundColor: C.surfaceCard, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 9 },
  ward: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.surfaceCard, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 18, padding: 14 },
  sw: { width: 12, height: 12, borderRadius: 4 },
});
