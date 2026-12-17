/** A goal: ready examples first, then every choice. It counts only. */
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Txt } from '@/components/ui';

import { newId } from '../../engine/events';
import type { Goal } from '../../engine/metrics';
import { EXAMPLES, goalSentence, METRICS, newGoal, PERIODS } from '../../model/goals';
import { passage } from '../../model/words';
import { actWithUndo, goalsOf, say, setDoc, useHifz } from '../../store';
import { askPick, leave } from '../go';
import { DayField } from '../Calendar';
import { Btn, C, Card, Chips, Fold, H3, Head, Mut, Page, Row, Step, useBack, useFolds } from '../kit';

const keys = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[];

export default function GoalEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { docs, day } = useHifz();
  const [g, setG] = useState<Goal>(() => {
    const was = id ? goalsOf(docs).find((x) => x.id === id) : undefined;
    if (!was) return newGoal(day);
    const { id: _, ...rest } = was;
    return rest;
  });
  const folds = useFolds();
  const set = (x: Partial<Goal>) => setG((was) => ({ ...was, ...x }));
  const m = METRICS[g.m];
  const back = () => {
    if (id) say('بقي كل شيء كما كان');
    leave();
  };
  useBack(back);
  const save = () => void actWithUndo(setDoc('goal', id || newId(), g), id ? 'حُفظ التعديل' : 'أُضيف الهدف').then(leave, () => {});
  const choose = (k: Goal['m']) => set({ m: k, k: METRICS[k].first });
  return (
    <Page head={<Head title={id ? 'تعديل الهدف' : 'هدف جديد'} onBack={back} />} foot={<Btn big t={id ? 'حفظ التعديل' : 'أضف الهدف'} onPress={save} />}>
      <Card>
        <Txt weight="display" size={20} align="center" color={C.primaryTeal} style={{ lineHeight: 34 }} accessibilityLiveRegion="polite">{goalSentence(g)}</Txt>
        {g.m === 'range' ? (
          <Btn soft t={`${passage(g.a, g.b)} · تغيير`} onPress={() => askPick({ k: 'goal', cur: [g.a, g.b], onPick: ([[a, b]]) => set({ a, b }) })} />
        ) : (
          <Row t="المقدار"><Step name="المقدار" v={m.count(g.k)} onStep={(by) => set({ k: Math.min(m.max, Math.max(m.min, g.k + by)) })} /></Row>
        )}
      </Card>
      {id ? null : (
        <>
          <H3>أمثلة جاهزة</H3>
          <Chips wide L={EXAMPLES.map(([per, k, n], i) => [i, goalSentence({ ...g, per, m: k, k: n })] as const)} on={(i) => g.per === EXAMPLES[i][0] && g.m === EXAMPLES[i][1]} onPick={(i) => set({ per: EXAMPLES[i][0], m: EXAMPLES[i][1], k: EXAMPLES[i][2] })} />
        </>
      )}
      <Fold t="اختيار آخر" d={`${m.name} · ${PERIODS[g.per]}`} {...folds.is('more')}>{() => (
        <>
          <Mut>ما الذي نعدّه؟</Mut>
          <Chips L={keys(METRICS).map((k) => [k, METRICS[k].name] as const)} on={(k) => g.m === k} onPick={choose} />
          <Mut>المدة</Mut>
          <Chips L={keys(PERIODS).map((k) => [k, PERIODS[k]] as const)} on={(k) => g.per === k} onPick={(per) => set({ per })} />
          {g.per === 'date' ? <DayField label="ينتهي في" v={g.end} min={day} today={day} onPick={(end) => set({ end })} /> : null}
        </>
      )}</Fold>
      <Mut>الهدف يعدّ إنجازك فقط. فواته لا ينقص محفوظك، ولا يزيد على وردك.</Mut>
    </Page>
  );
}
