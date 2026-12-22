/** The module's settings. What a setting does not change is not said. */
import { useEffect, useMemo, useState } from 'react';

import { ensurePermission } from '@/lib/notifications';

import { anyReminder } from '../../reminders';
import type { RepKind } from '../../model/session';
import { REP_STEPS } from '../../model/session';
import { stepIn } from '../../model/wird';
import { ar, ayahName, clock, cnt, dayOf, nChanges, nChangesObj, nTimes, when } from '../../model/words';
import { readOldNotes, restoreNote, say, setPrefs, useHifz, type Note, type Prefs } from '../../store';
import type { OldNote } from '../../db/sync';
import { syncNow, useHifzSync } from '../../sync';
import { savedOf } from '../../recording';
import { RecFolder } from '../../recording/ui';
import { canListen } from '../../recite/files';
import { Downloads, HearSettings, hearText, useReciter } from '../../recite/ui';
import { leave, to } from '../go';
import { noteText } from '../notes';
import { Btn, Card, Chips, Fold, Head, Hint, Li, Mut, P, Page, Row, Step, Tog, useFolds } from '../kit';
import { MushafChoice, SizeRow } from './Session';

const REPS: [RepKind, string, string][] = [['new', 'الجديد', 'المعتاد ٥'], ['near', 'القريب', 'المعتاد ٥'], ['far', 'البعيد', 'كما تختار']];
const REMIND: [keyof Prefs['rem'], string][] = [['near', 'الجديد والقريب'], ['far', 'البعيد'], ['cyc', 'الدورات والسرد والمواعيد'], ['goal', 'الأهداف'], ['lapse', 'عند ترك الورد']];
const TIMES = ['05:30', '08:00', '16:00', '20:00', '21:30'];

export default function Settings() {
  const { prefs } = useHifz();
  const folds = useFolds();
  const reciter = useReciter();
  const recs = useHifz((h) => h.recs);
  const saved = useMemo(() => savedOf(recs), [recs]);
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
      <Li icon="help-circle" t="دليل الاستخدام" d="كيف تستفيد من المنظومة، مع نماذج" onPress={() => to('guide')} />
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
      {canListen() ? <Fold t="تلاوة القارئ" d={hearText(prefs.hear, reciter)} {...folds.is('hear')}>{() => <><HearSettings /><Downloads /></>}</Fold> : null}
      <Fold t="التذكيرات" d={anyReminder(prefs) ? `${clock(prefs.remT)} كل يوم فيه ورد` : 'متوقفة'} {...folds.is('rem')}>{() => (
        <>
          {REMIND.map(([k, t]) => <Tog key={k} on={prefs.rem[k]} t={t} onToggle={() => turn(k)} />)}
          <Mut>وقت التذكير</Mut>
          <Chips L={TIMES.map((t) => [t, clock(t)] as const)} on={(t) => t === prefs.remT} onPick={(remT) => setPrefs({ remT })} />
          {refused && anyReminder(prefs) ? <Hint t="الإشعارات موقوفة لهذا التطبيق في إعدادات هاتفك، فلن يصلك التذكير." /> : <Mut>تذكير بالورد في وقتك كل يوم. وإن بقي الورد دون إتمام جاءك تنبيه في المساء، ثم في صباح اليوم التالي، ثم بعد غياب ثلاثة أيام وسبعة. كلها على هذا الهاتف وتعمل دون إنترنت، وتتوقف حين تُتمّ الورد.</Mut>}
        </>
      )}</Fold>
      <Fold t="تسجيلاتي الصوتية" d={saved.length ? `${cnt(saved.length, 'تسجيل واحد', 'تسجيلان', 'تسجيلات', 'تسجيلًا')} · نحو ${ar(Math.max(1, Math.round(saved.reduce((n, r) => n + r.bytes, 0) / 1048576)))} م.ب` : 'لا تسجيلات'} {...folds.is('rec')}>{() => (
        <>
          <P>تُحفظ على هاتفك وحده، ولا تُرفع إلى الخادم. والتسجيل اختياري في كل جلسة.</P>
          <RecFolder />
          {saved.length ? <Btn soft t="عرض التسجيلات" onPress={() => to('log', { f: 'rec' })} /> : null}
        </>
      )}</Fold>
      <Sync {...folds.is('sync')} />
      <Card><Tog on={prefs.onHome} t="إظهار ورد اليوم في رئيسية التطبيق" onToggle={() => setPrefs({ onHome: !prefs.onHome })} /></Card>
    </Page>
  );
}

/** «المزامنة»: said only here, never on the screens of the day. */
function Sync({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { state, pending, refused, last } = useHifzSync();
  const [old, setOld] = useState<OldNote[]>([]);
  useEffect(() => {
    if (open) void readOldNotes().then(setOld).catch(() => {});
  }, [open, last]);
  if (state === 'off')
    return (
      <Fold t="المزامنة" d="على هذا الهاتف فقط" open={open} onToggle={onToggle}>{() => (
        <P>كل ما تسجّله محفوظ على هذا الهاتف وحده. إن أنشأت حسابًا حُفظ فيه، ووجدته على أي هاتف تدخل منه.</P>
      )}</Fold>
    );
  const now = state === 'busy' ? 'تجري الآن' : pending ? `ينتظر الإرسال: ${nChanges(pending)}` : last ? 'كل شيء محفوظ في حسابك' : 'لم تجرِ بعد';
  const at = last === null ? null : new Date(last);
  const lately = at && `${when(dayOf(at), dayOf(new Date()))}، ${clock(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`)}`;
  return (
    <Fold t="المزامنة" d={now} open={open} onToggle={onToggle}>{() => (
      <>
        {lately ? <Mut>{`آخر مزامنة: ${lately}`}</Mut> : null}
        {state === 'failed' ? <Mut>لم يتم الاتصال بالخادم. تُعاد المحاولة تلقائيًا، وكل شيء محفوظ على هاتفك.</Mut> : null}
        {refused ? <Mut>{`لم يقبل الخادم ${nChangesObj(refused)}. تبقى على هاتفك، وتُعاد المحاولة غدًا. تأكد من تاريخ الهاتف.`}</Mut> : null}
        <Btn soft off={state === 'busy'} t="زامن الآن" onPress={() => void syncNow().then((ok) => say(ok ? 'حُفظ كل شيء في حسابك' : 'تعذّر الاتصال. بياناتك محفوظة على الهاتف.'))} />
        {old.length ? <Mut>ملاحظات حلّ محلها ما كتبته على هاتف آخر. تبقى هنا ٣٠ يومًا، والمسها لتعيدها.</Mut> : null}
        {old.map((x) => <Li key={x.id} icon="rotate-ccw" t={ayahName(x.g)} d={noteText(x.body as Note)} onPress={() => void restoreNote(x).then(() => { setOld(old.filter((y) => y.id !== x.id)); say('أُعيدت الملاحظة'); }).catch(() => {})} />)}
      </>
    )}</Fold>
  );
}
