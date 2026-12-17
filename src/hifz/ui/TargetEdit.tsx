/** What to do and by when, said as one sentence and changed piece by piece: for a challenge and for a goal of two. */
import { View } from 'react-native';

import { Txt } from '@/components/ui';

import type { Target, TargetKind } from '../engine/metrics';
import { JUZ_PAGES, countOf, daysOn, isAmount, sameTarget, spanText, TARGETS, targetText, type Offer } from '../model/targets';
import { dayDate, nDaysNom, juzSeg, passage, weekdaysText } from '../model/words';
import { DayField } from './Calendar';
import { askPick } from './go';
import { Btn, C, Card, Chips, H3, Mut, Row, Seg, Step, Tog } from './kit';

export const MAX_DAYS = 90;
/** `wd`: only the days of the plan are counted. */
export type Draft = { t: Target; days: number; wd: boolean };
const SPANS = [7, 14, 30];
/** Never more days than the period has; and a passage only where one may be. */
export const tidy = (x: Draft, today: number, plan: readonly number[]): Draft => {
  const wd = x.wd && x.t.m === 'days' && plan.length > 0;
  const top = x.t.m === 'days' ? Math.max(1, daysOn(today, x.days, wd ? plan : null)) : TARGETS[x.t.m].max;
  return { ...x, wd, t: { m: x.t.m, n: Math.min(top, Math.max(1, x.t.n)), ...(x.t.seg && isAmount(x.t.m) ? { seg: x.t.seg } : {}) } };
};

export function TargetEdit({ v, onChange, kinds, today, plan = [], offers, note }: {
  v: Draft; onChange: (v: Draft) => void; kinds: readonly TargetKind[]; today: number;
  /** Weekdays of the student's plan; none: not offered. */
  plan?: readonly number[]; offers: readonly Offer[]; note?: string;
}) {
  const { t } = v;
  const set = (x: Partial<Draft>) => onChange(tidy({ ...v, ...x }, today, plan));
  const amount = isAmount(t.m);
  const end = today + v.days - 1;
  const juz = amount && t.n >= JUZ_PAGES && t.n % JUZ_PAGES === 0;
  const step = (by: 1 | -1) => {
    const big = juz && !(by < 0 && t.n === JUZ_PAGES) ? JUZ_PAGES : 1;
    set({ t: { ...t, n: t.n + by * big } });
  };
  return (
    <>
      <Card>
        <Txt weight="display" size={20} align="center" color={C.primaryTeal} style={{ lineHeight: 34 }} accessibilityLiveRegion="polite">{targetText(t)}</Txt>
        <Mut align="center">{`${note ? `${note} · ` : ''}حتى ${dayDate(end)}`}</Mut>
        {amount ? <Seg L={[['n', 'مقدار'], ['seg', 'مقطع بعينه']] as const} v={t.seg ? 'seg' : 'n'} onPick={(k) => set({ t: { ...t, seg: k === 'seg' ? (t.seg ?? offers.find((o) => o.t.m === t.m && o.t.seg)?.t.seg ?? juzSeg(30)) : undefined } })} /> : null}
        {t.seg ? (
          <Btn soft icon="book-open" t={`${passage(...t.seg)} · تغيير`} onPress={() => askPick({ k: 'goal', cur: t.seg, onPick: ([s]) => set({ t: { ...t, seg: s } }) })} />
        ) : (
          <>
            <Row t="المقدار"><Step name="المقدار" v={countOf(t.m, t.n)} onStep={step} /></Row>
            <Chips L={TARGETS[t.m].quick.filter((n) => t.m !== 'days' || n <= v.days).map((n) => [n, countOf(t.m, n)] as const)} on={(n) => n === t.n} onPick={(n) => set({ t: { ...t, n } })} />
          </>
        )}
      </Card>
      {offers.length ? (
        <>
          <H3>مقترح من نشاطك</H3>
          <Chips wide L={offers.map((o, i) => [i, `${targetText(o.t)} · ${spanText(o.days)}`] as const)} on={(i) => v.days === offers[i].days && sameTarget(offers[i].t, t) && (!!t.seg || offers[i].t.n === t.n)} onPick={(i) => set(offers[i])} />
        </>
      ) : null}
      <H3>ما الذي نعدّه؟</H3>
      <Chips L={kinds.map((k) => [k, TARGETS[k].name] as const)} on={(k) => k === t.m} onPick={(m) => set({ t: { m, n: m === t.m ? t.n : TARGETS[m].quick[1], seg: isAmount(m) ? t.seg : undefined } })} />
      {t.m === 'days' && plan.length ? <Card><Tog on={v.wd} t="أيام خطتي فقط" d={weekdaysText(plan)} onToggle={() => set({ wd: !v.wd })} /></Card> : null}
      <H3>المدة</H3>
      <Chips L={[...SPANS.map((n) => [n, spanText(n)] as const), [0, 'حتى تاريخ أختاره'] as const]} on={(n) => (n ? v.days === n : !SPANS.includes(v.days))} onPick={(n) => set({ days: n || 10 })} />
      {SPANS.includes(v.days) ? null : (
        <View>
          <DayField label="ينتهي في" v={end} min={today} today={today} onPick={(d) => set({ days: Math.min(MAX_DAYS, d - today + 1) })} />
          <Mut>{`${nDaysNom(v.days)} مع اليوم. أطول مدة ${nDaysNom(MAX_DAYS)}.`}</Mut>
        </View>
      )}
    </>
  );
}
