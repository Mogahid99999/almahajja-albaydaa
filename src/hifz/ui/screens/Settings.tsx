/** The module's settings. What a setting does not change is not said. */
import { useState } from 'react';

import { ensurePermission } from '@/lib/notifications';

import { anyReminder } from '../../reminders';
import type { RepKind } from '../../model/session';
import { REP_STEPS } from '../../model/session';
import { stepIn } from '../../model/wird';
import { ar, clock, nTimes } from '../../model/words';
import { setPrefs, useHifz, type Prefs } from '../../store';
import { leave } from '../go';
import { Card, Chips, Fold, Head, Hint, Mut, Page, Row, Step, Tog, useFolds } from '../kit';
import { MushafChoice, SizeRow } from './Session';

const REPS: [RepKind, string, string][] = [['new', 'الجديد', 'المعتاد ٥'], ['near', 'القريب', 'المعتاد ٥'], ['far', 'البعيد', 'كما تختار']];
const REMIND: [keyof Prefs['rem'], string][] = [['near', 'الجديد والقريب'], ['far', 'البعيد'], ['cyc', 'الدورات والسرد والمواعيد'], ['goal', 'الأهداف']];
const TIMES = ['05:30', '08:00', '16:00', '20:00', '21:30'];

export default function Settings() {
  const { prefs } = useHifz();
  const folds = useFolds();
  const [refused, setRefused] = useState(false);
  const short = (n: number) => (n ? ar(n) : 'بلا حد');
  const turn = (k: keyof Prefs['rem']) => {
    const on = !prefs.rem[k];
    setPrefs({ rem: { ...prefs.rem, [k]: on } });
    // Asked for at the first press, never before it.
    if (on) void ensurePermission().then((x) => setRefused(x !== 'granted'));
  };
  return (
    <Page bar head={<Head title="إعدادات الحفظ" onBack={leave} />}>
      <Card>
        <SizeRow />
        <Mut>لنص القرآن في «نص أكبر» و«آية آية». وصفحة المصحف ثابتة الحجم.</Mut>
        <MushafChoice />
      </Card>
      <Fold t="عدد التكرار" d={REPS.map(([k, t]) => `${t} ${short(prefs.reps[k])}`).join(' · ')} {...folds.is('reps')}>{() => (
        <>
          {REPS.map(([k, t, d]) => <Row key={k} t={t} d={d}><Step name={`تكرار ${t}`} v={nTimes(prefs.reps[k])} onStep={(by) => setPrefs({ reps: { ...prefs.reps, [k]: stepIn(REP_STEPS, prefs.reps[k], by) } })} /></Row>)}
          <Mut>يبدأ به كل نوع من الجلسات، وتغيّره داخل أي جلسة. هو تذكير لك، ولا يُشترط إتمامه.</Mut>
        </>
      )}</Fold>
      <Fold t="التذكيرات" d={anyReminder(prefs) ? `${clock(prefs.remT)} كل يوم فيه ورد` : 'متوقفة'} {...folds.is('rem')}>{() => (
        <>
          {REMIND.map(([k, t]) => <Tog key={k} on={prefs.rem[k]} t={t} onToggle={() => turn(k)} />)}
          <Mut>وقت التذكير</Mut>
          <Chips L={TIMES.map((t) => [t, clock(t)] as const)} on={(t) => t === prefs.remT} onPick={(remT) => setPrefs({ remT })} />
          {refused && anyReminder(prefs) ? <Hint t="الإشعارات موقوفة لهذا التطبيق في إعدادات هاتفك، فلن يصلك التذكير." /> : <Mut>تذكير واحد في اليوم على هذا الهاتف، ويعمل دون إنترنت.</Mut>}
        </>
      )}</Fold>
      <Card><Tog on={prefs.onHome} t="إظهار ورد اليوم في رئيسية التطبيق" onToggle={() => setPrefs({ onHome: !prefs.onHome })} /></Card>
    </Page>
  );
}
