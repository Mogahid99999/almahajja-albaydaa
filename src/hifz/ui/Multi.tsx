/** Several at once: juz, hizbs, suras and passages. What is chosen stays in sight and leaves at a touch. */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import { faces, size, type Segs } from '../engine/segs';
import { ALL_JUZ, isWhole, multiCount, multiSegs, noMulti, suraMatches, type Multi as Choice } from '../model/picker';
import { amount, ar, ayahCount, cnt, hizbSeg, juzSeg, nAyat, passage, suraName, suraSeg } from '../model/words';
import { askPick } from './go';
import { C, Ic, Link, Mut, Search, Seg } from './kit';
import { Grid, KeptKey, Tick } from './screens/Pick';

const flip = (L: readonly number[], v: number) => (L.includes(v) ? L.filter((x) => x !== v) : [...L, v]);
const NONE: Segs = [];
type Props = { o: Choice; onChange: (next: (o: Choice) => Choice) => void; /** Already recorded, so not offered. */ kept?: Segs };

export function Multi({ o, onChange, kept }: Props) {
  const [q, setQ] = useState('');
  const K = kept ?? NONE;
  const juz = useMemo(() => Array.from({ length: 30 }, (_, i) => isWhole(K, juzSeg(i + 1))), [K]);
  const hizb = useMemo(() => Array.from({ length: 60 }, (_, i) => isWhole(K, hizbSeg(i + 1))), [K]);
  const grid = (n: number, label: string, L: number[], off: boolean[], pick: (v: number) => void) => (
    <>
      <Grid n={n} label={label} look={(v) => (L.includes(v) ? 'end' : '')} kept={(v) => off[v - 1]} off={(v) => off[v - 1]} onPick={pick} />
      {off.some(Boolean) ? <KeptKey t="مسجّل في محفوظك من قبل" /> : null}
    </>
  );
  const suras = o.t === 'sura' ? suraMatches(q) : [];
  return (
    <>
      <Seg L={[['juz', 'أجزاء'], ['hizb', 'أحزاب'], ['sura', 'سور']]} v={o.t} onPick={(t) => onChange((x) => ({ ...x, t }))} />
      {o.t === 'juz' ? grid(30, 'الجزء', o.j, juz, (v) => onChange((x) => ({ ...x, j: flip(x.j, v) })))
        : o.t === 'hizb' ? grid(60, 'الحزب', o.h, hizb, (v) => onChange((x) => ({ ...x, h: flip(x.h, v) })))
        : (
          <>
            <Search v={q} onChange={setQ} placeholder="اكتب اسم السورة أو رقمها" label="بحث في السور" />
            <View>
              {suras.map((i) => {
                const off = isWhole(K, suraSeg(i));
                return <Tick key={i} on={o.s.includes(i)} off={off} n={ar(i + 1)} t={suraName(i)} d={off ? 'مسجّلة من قبل' : nAyat(ayahCount(i))} onPress={() => onChange((x) => ({ ...x, s: flip(x.s, i) }))} />;
              })}
            </View>
            {suras.length ? null : <Mut>لا توجد سورة بهذا الاسم.</Mut>}
          </>
        )}
      <Link t="أضف آيات أو صفحات بعينها" onPress={() => askPick({ k: 'ow', onPick: (L) => onChange((x) => ({ ...x, x: [...x.x, ...L] })) })} />
    </>
  );
}
/** What is chosen so far, each with its way out. */
export function Tray({ o, onChange }: Props) {
  const n = multiCount(o);
  if (!n) return null;
  const M = multiSegs(o);
  const up = (L: number[]) => [...L].sort((a, b) => a - b);
  const L: [string, () => void][] = [
    ...(o.j.length === 30 ? [['القرآن كاملًا', () => onChange((x) => ({ ...x, j: [] }))] as [string, () => void]] : up(o.j).map((j): [string, () => void] => [`الجزء ${ar(j)}`, () => onChange((x) => ({ ...x, j: flip(x.j, j) }))])),
    ...up(o.h).map((h): [string, () => void] => [`الحزب ${ar(h)}`, () => onChange((x) => ({ ...x, h: flip(x.h, h) }))]),
    ...o.s.map((i): [string, () => void] => [suraName(i), () => onChange((x) => ({ ...x, s: flip(x.s, i) }))]),
    ...o.x.map((r, i): [string, () => void] => [passage(...r), () => onChange((x) => ({ ...x, x: x.x.filter((_, k) => k !== i) }))]),
  ];
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Txt size={14.5} weight="semibold" style={{ flex: 1 }}>{`اخترت ${cnt(n, 'نطاقًا واحدًا', 'نطاقين', 'نطاقات', 'نطاقًا')} · ${amount(faces(M), size(M))}`}</Txt>
        <Link t="مسح الكل" onPress={() => onChange((x) => ({ ...noMulti(), t: x.t }))} />
      </View>
      <View style={s.tags}>
        {L.slice(0, 6).map(([t, out], i) => (
          <Pressable key={`${t}${i}`} onPress={out} accessibilityRole="button" accessibilityLabel={`إزالة ${t}`} style={({ pressed }) => [s.tag, pressed && { opacity: 0.75 }]}>
            <Txt size={13.5} numberOfLines={1} style={{ flexShrink: 1 }}>{t}</Txt><Ic name="x" size={14} />
          </Pressable>
        ))}
        {L.length > 6 ? <Mut style={{ alignSelf: 'center' }}>{`و${ar(L.length - 6)} غيرها`}</Mut> : null}
      </View>
    </View>
  );
}
export const toggleAll = (o: Choice): Choice => (o.j.length === 30 ? { ...o, j: [] } : { ...ALL_JUZ });

const s = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, maxWidth: '100%', borderRadius: 12, backgroundColor: C.picked, paddingHorizontal: 11 },
});
