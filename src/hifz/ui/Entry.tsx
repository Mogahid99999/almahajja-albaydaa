/**
 * The ways into the module from the rest of the app. Each shows nothing while
 * the module is off, so those screens stay exactly as they are.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { keptOf } from '../engine/plan';
import { size, some } from '../engine/segs';
import { mostlyKept } from '../model/session';
import { hasWard } from '../model/wird';
import { ar, nAyat, nTime, pageSeg, passage, passages, planMinutes } from '../model/words';
import { useHifz } from '../store';
import { useHifzOpen } from '../useHifzOpen';
import { begin, itemMark, openSession, to } from './go';
import { Btn, C, Ic, Li, Link, Mut, Sheet, Two } from './kit';
import { Toast } from './Toast';
import { addPrior } from './ward';

export const useHifzOn = () => useHifzFlagsStore((s) => s.enabled);

/** Home: today's portion, and one press to begin it. */
export function HomeWard() {
  const open = useHifzOpen();
  const { st, day, plan, prefs, resume } = useHifz();
  if (!open || !prefs.onHome || !hasWard(st, day)) return null;
  const items = plan.items;
  const left = resume?.src && items.some((x) => x.key === resume.src) ? resume : null;
  const what = left ? passage(left.a, left.b) : items.length ? passages(items[0].segs) : 'لا شيء متبقٍ اليوم';
  const time = items.length ? `نحو ${nTime(planMinutes(items))}` : '';
  return (
    <View style={s.ward}>
      <Pressable onPress={() => to('')} accessibilityRole="button" accessibilityLabel={['ورد الحفظ', what, time].filter(Boolean).join('، ')} style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && { opacity: 0.8 }]}>
        <Txt size={12.5} color={C.onTealSecondary}>ورد الحفظ اليوم</Txt>
        <Txt size={16.5} weight="semibold" color={C.onTealPrimary} style={{ lineHeight: 27 }}>{what}</Txt>
        {time ? <Txt size={12.5} color={C.onTealSecondary}>{time}</Txt> : null}
      </Pressable>
      {items.length ? <Btn brass icon="play" t={left ? 'أكمل' : 'ابدأ'} label={`${left ? 'أكمل' : 'ابدأ'} ورد الحفظ`} onPress={() => openSession(left ?? itemMark(items[0]))} style={{ flexGrow: 0 }} /> : null}
    </View>
  );
}

/** The mushaf's index. */
export function MushafRow() {
  if (!useHifzOn()) return null;
  return <View style={s.gap}><Li icon="target" t="حفظ القرآن ومراجعته" d="وردك ومحفوظك وخططك" onPress={() => to('')} /></View>;
}

/** «رحلتي العلمية» */
export function JourneyRow() {
  const open = useHifzOpen();
  const st = useHifz((h) => h.st);
  if (!open) return null;
  const n = size(keptOf(st));
  return <View style={s.gap}><Li icon="target" t="حفظ القرآن" d={n ? `${nAyat(n)} محفوظة` : 'لم تسجّل محفوظًا بعد'} onPress={() => to('', { t: 'mine' })} /></View>;
}

/** What was just added, with the way back from it. */
export const ReaderToast = () => (useHifzOn() ? <Toast top /> : null);

/** The reader: this page into a session, or into what is memorized. */
export function ReaderAction({ page, compact }: { page: number; /** Only the picture, where the bar is full. */ compact?: boolean }) {
  const open = useHifzOpen();
  const [sheet, setSheet] = useState(false);
  const st = useHifz((h) => h.st);
  if (!open) return null;
  const seg = pageSeg(page);
  const kept = mostlyKept(st, seg);
  const go = (k: 'new' | 'review' | 'test') => {
    setSheet(false);
    begin(k, [seg]);
  };
  return (
    <>
      <Pressable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel="احفظ أو راجع" hitSlop={4} style={({ pressed }) => [s.reader, pressed && { opacity: 0.75 }]}>
        {compact ? <Ic name="target" size={18} /> : <Txt size={12.5} weight="semibold" color={C.primaryTeal}>احفظ أو راجع</Txt>}
      </Pressable>
      <Sheet open={sheet} onClose={() => setSheet(false)} title={`صفحة ${ar(page)}`}>
        <Mut>{passage(...seg)}</Mut>
        {kept ? <Btn big t="راجعها" onPress={() => go('review')} /> : <Btn big t="احفظها" onPress={() => go('new')} />}
        <Two>
          {kept ? <Btn soft t="احفظها" onPress={() => go('new')} /> : <Btn soft t="راجعها" onPress={() => go('review')} />}
          <Btn soft t="سمّعها" onPress={() => go('test')} />
        </Two>
        {some(keptOf(st)) && kept ? null : <Link t="أحفظها من قبل، أضفها" onPress={() => { setSheet(false); void addPrior([seg], 2, 'الصفحة في محفوظك').catch(() => {}); }} />}
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  ward: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.primaryTeal, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 12 },
  gap: { marginBottom: 12 },
  reader: { height: 38, minWidth: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11, borderWidth: 1, borderColor: C.accentBrass, paddingHorizontal: 9, backgroundColor: 'rgba(252,248,238,0.6)' },
});
