/** Recordings in the lists: the player and what can be done with one; the folder; a take left unsaved. */
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';
import { APP_FOLDER, RECORDINGS_FOLDER } from '@/lib/publicFolder';
import { hasResult, readResult } from '@/tasmee/keep';
import { summarize, type Summary } from '@/tasmee/results';

import { ar, minSec, passage, when } from '../model/words';
import { say, useHifz } from '../store';
import { Btn, C, Card, Ic, Link, Mut, P, Two, type Icon } from '../ui/kit';
import { ResultsSheet } from '../ui/listen/ResultsSheet';
import { findInFolder, isLive, keepCopy, moveAllToFolder, removeRecording, saveTake, takesOf, tell, type Recording } from '.';
import { chooseFolder, exists, folderReady, isPublic } from './files';
import { RecPlayer } from './Player';

/**
 * A copy outside the app. Android: into the app's folder on the phone, with no other app in between.
 * iPhone has no such folder: the copy is handed to the app the student picks, by his own hand.
 */
const copy = (r: Recording) =>
  Platform.OS === 'android'
    ? tell(keepCopy(r.id).then((ok) => say(ok ? `حُفظ في مجلد «${APP_FOLDER} ‹ ${RECORDINGS_FOLDER}» على هاتفك` : 'تعذّر الحفظ في المجلد. التسجيل باقٍ داخل التطبيق')), 'لم يُختر مجلد. بقي التسجيل داخل التطبيق.')
    : tell(Sharing.shareAsync(r.uri, { mimeType: 'audio/aac', UTI: 'public.aac-audio', dialogTitle: 'تسجيلك' }));

/**
 * What can be done with a recording: equal tiles in one row, a short word under an icon. Three
 * links of full sentences side by side ran off the screen (the owner, 2026-12-25).
 */
function Act({ icon, t, label, onPress, bad }: { icon: Icon; t: string; label: string; onPress: () => void; bad?: boolean }) {
  const ink = bad ? C.bad : C.primaryTeal;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12, backgroundColor: C.surfaceInset, opacity: pressed ? 0.7 : 1 })}
    >
      <Ic name={icon} size={18} color={ink} />
      <Txt size={12.5} weight="semibold" color={ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t}</Txt>
    </Pressable>
  );
}

export function RecBox({ r, onGone }: { r: Recording; onGone?: () => void }) {
  const here = exists(r.uri);
  const gone = () => tell(removeRecording(r.id).then((back) => {
    onGone?.();
    say('حُذف التسجيل، وبقيت الجلسة في سجلك', 'تراجع', back);
  }));
  // A take the app listened to keeps its notes beside it, on the phone only.
  const [notes, setNotes] = useState<Summary | null>(null);
  const [kept] = useState(() => hasResult(r.id));
  const openNotes = () => tell(readResult(r.id).then((x) => (x ? setNotes(summarize(x.take)) : say('لم تُحفظ ملاحظات هذا التسجيل'))));
  return (
    <View style={{ gap: 8 }}>
      <RecPlayer key={r.uri} r={r} />
      {here ? null : <Btn soft t="ابحث عنه مرة أخرى" onPress={() => tell(findInFolder().then((n) => say(n ? 'وُجد، وأُعيد ربطه' : 'لم نجده في المجلد')))} />}
      <ResultsSheet open={!!notes} s={notes} onClose={() => setNotes(null)} onDone={() => setNotes(null)} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {kept ? <Act icon="file-text" t="الملاحظات" label="ملاحظات التسميع" onPress={openNotes} /> : null}
        {here && !isPublic(r.uri) ? <Act icon="download" t="حفظ في الهاتف" label={Platform.OS === 'android' ? 'احفظه في مجلد التطبيق' : 'احفظ نسخة'} onPress={() => copy(r)} /> : null}
        <Act bad icon="trash-2" t="حذف" label="احذف التسجيل" onPress={gone} />
      </View>
    </View>
  );
}

/** Where they are. Android only: on an iPhone they stay inside the app. */
export function RecFolder() {
  const recs = useHifz((h) => h.recs);
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => void folderReady().then(setReady), [recs]);
  if (Platform.OS !== 'android') return <Mut>تُحفظ داخل التطبيق، وحذف التطبيق يحذفها. لتبقى معك اختر «احفظ نسخة».</Mut>;
  if (ready === null) return null;
  const choose = () => tell(chooseFolder().then(async () => {
    await moveAllToFolder();
    const n = await findInFolder();
    setReady(true);
    say(n ? `وُجدت في المجلد تسجيلات سابقة: ${ar(n)}` : 'تُحفظ تسجيلاتك الآن في مجلدك');
  }), 'لم يُختر مجلد. تبقى التسجيلات داخل التطبيق.');
  if (!ready) return <><Mut>تسجيلاتك داخل التطبيق الآن، وحذفه يحذفها. اختر مجلدًا في هاتفك لتبقى فيه وتصل إليها من مدير الملفات.</Mut><Btn soft icon="folder" t="اختر المجلد" onPress={choose} /></>;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ic name="folder" size={17} /><Txt size={13.5} style={{ flex: 1, lineHeight: 23 }}>{`${APP_FOLDER} ‹ ${RECORDINGS_FOLDER}`}</Txt></View>
      <Link align="right" t="ابحث عن تسجيلات سابقة في المجلد" onPress={() => tell(findInFolder().then((n) => say(n ? `أُضيف ${ar(n)}` : 'لا تسجيلات أخرى في المجلد')))} />
    </View>
  );
}

/** The app was closed while recording, or before the take was saved. */
export function LeftTake() {
  const recs = useHifz((h) => h.recs);
  const day = useHifz((h) => h.day);
  const r = takesOf(recs).find((x) => !isLive(x.id) && x.seconds > 0);
  if (!r) return null;
  return (
    <Card style={{ borderColor: C.accentBrass }}>
      <P>وُجد تسجيل لم يُحفظ</P>
      <Mut>{`${passage(r.a, r.b)} · ${when(r.day, day)} · ${minSec(r.seconds)}`}</Mut>
      <RecPlayer key={r.id} r={r} />
      <Two>
        <Btn t="احفظه" onPress={() => tell(saveTake(r.id).then(() => say('حُفظ التسجيل على هاتفك')))} />
        <Btn soft t="احذفه" onPress={() => tell(removeRecording(r.id).then((back) => say('حُذف التسجيل', 'تراجع', back)))} />
      </Two>
    </Card>
  );
}
