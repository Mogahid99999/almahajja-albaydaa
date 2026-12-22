/** One juz, page by page: choose one or several and act on them. */
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Txt } from '@/components/ui';

import { levelOf } from '../../engine/metrics';
import { keptOf } from '../../engine/plan';
import { suraOf } from '../../engine/quran';
import { juzPages, pagesSeg } from '../../model/map';
import { ar, juzSeg, keptShare, LEVELS, pageSeg, suraName } from '../../model/words';
import { useHifz } from '../../store';
import { begin, leave } from '../go';
import { Btn, C, Chosen, Head, Link, P, Page } from '../kit';
import { START } from '../names';
import { addPrior } from '../ward';
import { LIGHT, MapKey, usePages, type MapView } from './Mine';

export default function Juz() {
  const x = useLocalSearchParams<{ j: string; v?: MapView }>();
  const j = Math.min(30, Math.max(1, Number(x.j) || 1));
  const v: MapView = x.v === 'kd' ? 'kd' : 'str';
  const st = useHifz((s) => s.st);
  const look = usePages(v);
  const [sel, setSel] = useState<number[]>([]);
  const { width } = useWindowDimensions();
  const [first, last] = juzPages(j);
  const lo = Math.min(...sel);
  const hi = Math.max(...sel);
  const all = sel.length > 0 && lo === first && hi === last;
  const K = keptOf(st);
  const share = keptShare(K, ...juzSeg(j));
  const seg = sel.length ? pagesSeg(lo, hi) : null;
  const known = !!seg && keptShare(K, ...seg) > 0.5;
  const cols = Math.floor((width - 28 + 7) / 71);
  const w = Math.floor((width - 28 - (cols - 1) * 7) / cols) - 0.5;
  const tap = (p: number) => setSel(sel.length === 1 ? (sel[0] === p ? [] : [sel[0], p]) : [p]);
  return (
    <Page
      head={<Head title={`الجزء ${ar(j)}`} sub={share ? `${ar(Math.round(share * 100))}٪ محفوظ` : 'لم تسجّل منه محفوظًا'} onBack={leave} end={<Link t={all ? 'إلغاء التحديد' : 'الجزء كله'} onPress={() => setSel(all ? [] : [first, last])} />} />}
      foot={seg ? (
        <>
          <Chosen t={lo === hi ? `صفحة ${ar(lo)}` : `الصفحات ${ar(lo)}–${ar(hi)}`} onClear={() => setSel([])} />
          <View style={{ flexDirection: 'row', gap: 7 }}>
            {(known ? (['review', 'test', 'new'] as const) : (['new', 'review', 'test'] as const)).map((k, i) => <Btn key={k} soft={i > 0} t={START[k].t} onPress={() => begin(k, [seg])} style={{ flex: 1 }} />)}
          </View>
          {known ? null : <Link t="أحفظها من قبل، أضفها" onPress={() => { setSel([]); void addPrior([seg], 2, 'أُضيفت إلى محفوظك').catch(() => {}); }} />}
        </>
      ) : null}
      bar
    >
      <P>{sel.length === 1 ? 'المس صفحة أخرى لاختيار ما بينهما، أو اختر من الأسفل.' : 'المس صفحة، ثم أخرى لاختيار ما بينهما.'}</P>
      <View style={s.grid}>
        {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((p) => {
          const k = look[p - 1];
          const on = sel.length > 0 && p >= lo && p <= hi;
          const dark = LIGHT[v][k] === C.primaryTeal;
          const ink = dark ? C.onTealPrimary : C.textInk;
          return (
            <Pressable key={p} onPress={() => tap(p)} accessibilityRole="button" accessibilityLabel={`صفحة ${ar(p)}، ${LEVELS[levelOf(st, ...pageSeg(p))]}`} accessibilityState={{ selected: on }} style={({ pressed }) => [s.page, { width: w, backgroundColor: LIGHT[v][k] }, on && s.on, pressed && { opacity: 0.75 }]}>
              <Txt size={17} weight="semibold" align="center" color={ink}>{ar(p)}</Txt>
              <Txt size={12.5} align="center" numberOfLines={1} color={ink}>{suraName(suraOf(pageSeg(p)[0]))}</Txt>
            </Pressable>
          );
        })}
      </View>
      <MapKey v={v} />
    </Page>
  );
}
const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  page: { minHeight: 62, borderRadius: 12, borderWidth: 1, borderColor: C.borderSand2, justifyContent: 'center', paddingHorizontal: 3 },
  on: { borderWidth: 3, borderColor: C.accentBrass },
});
