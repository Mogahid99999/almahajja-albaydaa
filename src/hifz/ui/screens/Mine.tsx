/** «محفوظي» (prototype: f.js mine): the map of thirty juz, then what is recorded. */
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import { levelOf, totals } from '../../engine/metrics';
import { AYAH_COUNT } from '../../engine/quran';
import { juzPages, pageKinds, pageLevels } from '../../model/map';
import { hasWard } from '../../model/wird';
import { ar, cnt, juzSeg, LEVELS, nAyat, nNotes, nSessions, nSpots } from '../../model/words';
import { spotsOf, useHifz } from '../../store';
import { to } from '../go';
import { Btn, C, Li, Mut, Seg } from '../kit';

export type MapView = 'str' | 'kd';
export const KEY = {
  str: [[4, 'ثابت'], [3, 'متوسط'], [2, 'يحتاج مراجعة'], [1, 'قيد الحفظ']],
  kd: [[1, 'الجديد'], [2, 'القريب'], [3, 'البعيد'], [4, 'في دورة'], [5, 'خارج الورد']],
} as const satisfies Record<MapView, readonly (readonly [number, string])[]>;
const DARK = { str: ['#1d4740', C.accentBrass, '#dfa17c', '#8fc0ad', '#f6f0e2'], kd: ['#1d4740', C.accentBrass, '#8fc0ad', '#f6f0e2', '#c3a0c8', '#7c9790'] };
export const LIGHT = { str: ['#fffdf7', '#ead5a8', '#ecc2a8', '#a9cdbf', C.primaryTeal], kd: ['#fffdf7', C.accentBrass, '#a9cdbf', C.primaryTeal, '#d9c3dd', '#d9d3c1'] };
export function MapKey({ v, dark }: { v: MapView; dark?: boolean }) {
  return (
    <View style={s.key}>
      {KEY[v].map(([k, t]) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={[s.sw, { backgroundColor: (dark ? DARK : LIGHT)[v][k] }, !dark && { borderWidth: 1, borderColor: C.borderSand2 }]} />
          <Txt size={13} color={dark ? C.onTealPrimary : C.textSlate}>{t}</Txt>
        </View>
      ))}
    </View>
  );
}
export const usePages = (v: MapView): readonly number[] => {
  const st = useHifz((x) => x.st);
  return useMemo(() => (v === 'kd' ? pageKinds(st) : pageLevels(st)), [v, st]);
};

const JuzCell = memo(function JuzCell({ j, look, v, said }: { j: number; look: string; v: MapView; said: string }) {
  return (
    <Pressable onPress={() => to('juz/[j]', { j: String(j), v })} accessibilityRole="button" accessibilityLabel={said} style={({ pressed }) => [s.juz, pressed && { opacity: 0.7 }]}>
      <View style={s.pages}>{[...look].map((k, i) => <View key={i} style={[s.page, { backgroundColor: DARK[v][+k] }]} />)}</View>
      <Txt size={12.5} color="#d6e2dd" align="center">{ar(j)}</Txt>
    </Pressable>
  );
});

/** «١٢ موضعًا للتعثر، و٣ ملاحظات» */
const spotsText = (L: ReturnType<typeof spotsOf>): string => {
  const a = L.filter((x) => x.stumble).length;
  const b = L.filter((x) => x.note).length;
  return [a && `${nSpots(a)} للتعثر`, b && nNotes(b)].filter(Boolean).join('، و') || 'لا شيء مسجل';
};

export function Mine() {
  const { st, day, docs, events } = useHifz();
  const ward = hasWard(st, day);
  const [want, setView] = useState<MapView>('str');
  const v = ward ? want : 'str';
  const pages = usePages(v);
  const t = useMemo(() => totals(st), [st]);
  const spots = useMemo(() => spotsOf(docs), [docs]);
  const sessions = events.filter((e) => !e.deleted && e.kind !== 'prior' && e.kind !== 'remove').length;
  return (
    <>
      <View style={s.hero}>
        <View>
          <Txt align="center" weight="display" size={23} color={C.onTealPrimary} style={{ lineHeight: 38 }} accessibilityRole="header">{t.kept === AYAH_COUNT ? 'القرآن كاملًا' : t.kept ? nAyat(t.kept) : 'خريطتك فارغة'}</Txt>
          <Txt align="center" size={14} color="#d6e2dd" style={{ lineHeight: 23 }}>{t.kept ? [t.juz && t.kept < AYAH_COUNT ? cnt(t.juz, 'جزء كامل', 'جزءان كاملان', 'أجزاء كاملة', 'جزءًا كاملًا') : '', 'المس جزءًا لترى صفحاته'].filter(Boolean).join(' · ') : 'أضف ما تحفظه، أو المس جزءًا لتبدأ منه'}</Txt>
        </View>
        <View style={s.map}>
          {Array.from({ length: 30 }, (_, i) => {
            const [x, y] = juzPages(i + 1);
            return <JuzCell key={i} j={i + 1} v={v} look={pages.slice(x - 1, y).join('')} said={`الجزء ${ar(i + 1)}، ${LEVELS[levelOf(st, ...juzSeg(i + 1))]}`} />;
          })}
        </View>
        <MapKey v={v} dark />
        {ward ? <Seg dark L={[['str', 'قوة الحفظ'], ['kd', 'ما يشمله وردي']]} v={v} onPick={setView} /> : null}
      </View>
      <Btn soft icon="plus" t="أضف ما تحفظه" onPress={() => to('own')} />
      <View>
        <Li icon="clock" t="جلساتي وتسجيلاتي" d={nSessions(sessions)} onPress={() => to('log')} />
        <Li icon="book" t="ما سجّلته محفوظًا" d="راجع مقطعًا منه، أو أزله" onPress={() => to('ranges')} />
        <Li icon="flag" t="التعثر والملاحظات" d={spotsText(spots)} onPress={() => to('spots')} />
        <Li icon="edit-3" t="الاختبارات والمتشابهات" d="اختبر حفظك، وقارن بين المتشابهات" onPress={() => to('exams')} />
      </View>
      <Mut>قوة الحفظ تقدير من تقييمك لنفسك وتاريخ مراجعاتك، وليست حكمًا على إتقانك.</Mut>
    </>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: C.primaryTeal, borderRadius: 22, padding: 14, gap: 12 },
  map: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  juz: { width: '15.6%', minHeight: 52, gap: 1 },
  pages: { flexDirection: 'row', flexWrap: 'wrap', gap: 1.5, backgroundColor: '#173a34', borderRadius: 6, padding: 3, justifyContent: 'center' },
  page: { width: 6, height: 7, borderRadius: 1 },
  key: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  sw: { width: 12, height: 12, borderRadius: 3 },
});
