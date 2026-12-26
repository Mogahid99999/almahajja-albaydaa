/** The module's settings. What a setting does not change is not said. */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTasmeeAi } from '@/hooks/useTasmeeAi';
import { RIWAYA } from '@/tasmee/explain';
import { useRemote } from '@/tasmee/remote';
import { canSay } from '@/tasmee/say';
import { answerShare, loadShare, useShare } from '@/tasmee/share';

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
import { Downloads, HearSettings, hearText, useDownloadsText, useReciter } from '../../recite/ui';
import { leave, to } from '../go';
import { noteText } from '../notes';
import { Btn, C, Card, Chips, Fold, Head, Hint, Ic, Li, Mut, P, Page, Row, Step, Tog, useFolds, type Icon } from '../kit';
import { MushafChoice, SizeRow } from './Session';

const REPS: [RepKind, string, string][] = [['new', 'الجديد', 'المعتاد ٥'], ['near', 'القريب', 'المعتاد ٥'], ['far', 'البعيد', 'كما تختار']];
const REMIND: [keyof Prefs['rem'], string][] = [['near', 'الجديد والقريب'], ['far', 'البعيد'], ['cyc', 'الدورات والسرد والمواعيد'], ['goal', 'الأهداف'], ['lapse', 'عند ترك الورد']];
const TIMES = ['05:30', '08:00', '16:00', '20:00', '21:30'];
type Opt<K extends string> = readonly [K, string, string];
const LISTEN_GO: readonly Opt<Prefs['listenGo']>[] = [['tap', 'حين أضغط «ابدأ»', 'يُخفى النص وينتظرك التطبيق حتى تستعد.'], ['auto', 'مباشرة عند فتح التسميع', 'يبدأ الاستماع دون ضغط أي زر.']];
const LISTEN_HOLD: readonly Opt<'on' | 'hold'>[] = [['hold', 'أتوقف حتى أقرأها', 'لا يظهر شيء بعدها. تقرأ من عندها، وما قرأته بعدها تعيده.'], ['on', 'أكمل القراءة', 'يظهر ما تقرؤه بعدها، وتظهر المتروكة بالأحمر في مكانها.']];
const LISTEN_BUZZ: readonly Opt<Prefs['listenBuzz']>[] = [['again', 'مع كل محاولة خاطئة', 'يهتز بعد كل محاولة لم تقرأ فيها الكلمة صحيحة.'], ['once', 'مرة واحدة', 'عند الخطأ الأول في الكلمة فقط.']];

const OPEN_AFTER = [10, 15, 20, 30, 45, 60, 90];
const OPEN_WORDS = Array.from({ length: 15 }, (_, i) => i + 1);
const FIX_TRIES = [1, 2, 3, 4, 5, 6, 8, 10];

/** The app's voice: it opens after a silence, and says a mistake that was not put right. */
function VoiceSettings() {
  const prefs = useHifz((h) => h.prefs);
  return (
    <View style={st.group}>
      <View style={st.groupHead}>
        <Ic name="volume-2" size={17} color={C.accentBrassMuted} />
        <P weight="semibold">صوت التطبيق أثناء التسميع</P>
      </View>
      <Tog on={prefs.listenOpen} t="الاستفتاح عند السكوت" d="إن سكتَّ يُسمعك التطبيق ما بعد موضعك، كما يفتح الشيخ على طالبه." onToggle={() => setPrefs({ listenOpen: !prefs.listenOpen })} />
      {prefs.listenOpen ? (
        <>
          <Row t="بعد سكوت" d="المدة قبل أن يفتح عليك"><Step name="مدة السكوت" v={`${ar(prefs.listenOpenSecs)} ث`} onStep={(by) => setPrefs({ listenOpenSecs: stepIn(OPEN_AFTER, prefs.listenOpenSecs, by) })} /></Row>
          <Row t="عدد الكلمات" d="في أول مرة، ويزيد كلمة كلما بقيت ساكتًا"><Step name="عدد كلمات الاستفتاح" v={ar(prefs.listenOpenWords)} onStep={(by) => setPrefs({ listenOpenWords: stepIn(OPEN_WORDS, prefs.listenOpenWords, by) })} /></Row>
        </>
      ) : null}
      <Tog on={prefs.listenFix} t="تصحيح الخطأ بالصوت" d="إن أخطأت في كلمة ولم تصحّحها يُسمعك التطبيق الكلمة الصحيحة." onToggle={() => setPrefs({ listenFix: !prefs.listenFix })} />
      {prefs.listenFix && prefs.listenHold ? (
        <>
          <Row t="بعد كم محاولة" d="عدد محاولاتك قبل أن يصحّح لك"><Step name="عدد المحاولات" v={ar(prefs.listenFixTries)} onStep={(by) => setPrefs({ listenFixTries: stepIn(FIX_TRIES, prefs.listenFixTries, by) })} /></Row>
          <Mut>بعد أن يقولها لك مرة، يعيدها مع كل محاولة خاطئة حتى تقرأها.</Mut>
        </>
      ) : null}
      {prefs.listenFix && !prefs.listenHold ? <Mut>في «أكمل القراءة» يقولها لك من الخطأ الأول مباشرة، لأنك تواصل ولا تعود إليها.</Mut> : null}
      <Mut>كل كلمة يقولها لك التطبيق تُحسب خطأ في الحفظ في نتيجتك.</Mut>
      <Mut size={12}>مصدر تسجيلات الكلمات: مركز تفسير للدراسات القرآنية</Mut>
    </View>
  );
}

/** The fold's line: what the student chose, in a few words. */
const listenText = (p: Prefs) => `${p.listenGo === 'auto' ? 'يبدأ مباشرة' : 'يبدأ بزر «ابدأ»'} · ${p.listenHold ? 'يتوقف عند الخطأ' : 'المتروكة بالأحمر'}`;

/** One question of the settings and its answers: one is chosen. */
function Choice<K extends string>({ icon, t, L, v, onPick, first }: { icon: Icon; t: string; L: readonly Opt<K>[]; v: K; onPick: (k: K) => void; first?: boolean }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t} style={[st.group, first && { borderTopWidth: 0, paddingTop: 2 }]}>
      <View style={st.groupHead}>
        <Ic name={icon} size={17} color={C.accentBrassMuted} />
        <P weight="semibold">{t}</P>
      </View>
      {L.map(([k, name, d]) => {
        const on = k === v;
        return (
          <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="radio" accessibilityLabel={`${name}، ${d}`} accessibilityState={{ selected: on, checked: on }} style={[st.opt, on && st.optOn]}>
            <View style={[st.radio, on && { borderColor: C.primaryTeal }]}>{on ? <View style={st.radioDot} /> : null}</View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <P weight={on ? 'semibold' : 'medium'}>{name}</P>
              <Mut>{d}</Mut>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What he answered about the improvement reports, to change at any time. Kept in sight for who shares even after the administration stopped asking. */
function ShareSetting() {
  const wanted = useRemote((r) => r.now.collect);
  const answer = useShare((x) => x.answer);
  useEffect(() => void loadShare(), []);
  if (!wanted && answer !== 'yes') return null;
  return (
    <View style={st.group}>
      <Tog on={answer === 'yes'} t="المساعدة في تحسين التسميع" d="يُرسل إلى إدارة التطبيق ما سمعه مكتوبًا وقياساته ومواضع التوقف وأعطال التطبيق ونوع جوالك، دون صوتك أو اسمك." onToggle={() => void answerShare(answer !== 'yes')} />
    </View>
  );
}

/** How the app listens to a تسميع. */
function ListenSettings() {
  const prefs = useHifz((h) => h.prefs);
  // The word stays hidden: he can be asked for it again.
  const waits = prefs.listenHold;
  return (
    <>
      <Choice first icon="mic" t="متى يبدأ الاستماع؟" L={LISTEN_GO} v={prefs.listenGo} onPick={(listenGo) => setPrefs({ listenGo })} />
      <Choice icon="skip-forward" t="إذا تركت كلمة أو آية وقرأت ما بعدها" L={LISTEN_HOLD} v={prefs.listenHold ? 'hold' : 'on'} onPick={(k) => setPrefs({ listenHold: k === 'hold', listenBuzz: k === 'hold' ? 'again' : 'once', listenOpenWords: k === 'hold' ? 1 : 3 })} />
      {waits ? <Choice icon="smartphone" t="اهتزاز الهاتف عند الخطأ" L={LISTEN_BUZZ} v={prefs.listenBuzz} onPick={(listenBuzz) => setPrefs({ listenBuzz })} /> : null}
      {canSay() ? <VoiceSettings /> : null}
      <ShareSetting />
      <View style={st.foot}>
        {waits ? null : <Mut>يهتز الهاتف مرة واحدة عند كل كلمة متروكة.</Mut>}
        <Mut>{`${RIWAYA}.`}</Mut>
        <Mut>صوتك وتسجيلاتك تبقى على هاتفك، ولا يرسلها التطبيق إلى خادمه.</Mut>
      </View>
    </>
  );
}

export default function Settings() {
  const { prefs } = useHifz();
  const folds = useFolds();
  const reciter = useReciter();
  const ai = useTasmeeAi();
  const wordsToo = ai.available && canSay();
  const downloadsText = useDownloadsText();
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
      {ai.available ? <Fold t="التسميع الذكي" d={listenText(prefs)} {...folds.is('tasmee')}>{() => <ListenSettings />}</Fold> : null}
      {canListen() ? <Fold t="تلاوة القارئ" d={hearText(prefs.hear, reciter)} {...folds.is('hear')}>{() => <HearSettings />}</Fold> : null}
      {canListen() || wordsToo ? <Fold t="التنزيلات" d={downloadsText} {...folds.is('down')}>{() => <Downloads words={wordsToo} />}</Fold> : null}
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

const st = StyleSheet.create({
  group: { gap: 8, paddingTop: 14, marginTop: 6, borderTopWidth: 1, borderTopColor: C.borderSand2 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field },
  optOn: { borderColor: C.primaryTeal, backgroundColor: C.picked },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.accentBrassMuted, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.primaryTeal },
  foot: { gap: 2, paddingTop: 12 },
});
