/** Under the text while the app listens: what it is doing now, in one line. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { TASMEE_COLOR } from '@/tasmee/colors';
import type { Listen } from '@/tasmee/useListen';

import { ar, minSec } from '../../model/words';
import { C, Mut } from '../kit';

export const STOPPED = 'توقّف قليلًا: تذكّر الكلمة ثم أعد قراءتها، أو اكشفها.';

export function ListenStatus({ l }: { l: Listen }) {
  const [, tick] = useState(0);
  const on = l.phase === 'on';
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [on]);
  if (l.phase === 'preparing')
    return (
      <View style={s.row} accessible accessibilityLiveRegion="polite">
        <ActivityIndicator color={C.primaryTeal} />
        <View style={{ flex: 1 }}>
          <Txt size={14.5} weight="semibold">جارٍ تجهيز الاستماع…</Txt>
          {l.progress !== null && l.progress < 1 ? <Mut>{`يُنزَّل مرة واحدة ثم يعمل دون إنترنت: ${ar(Math.floor(l.progress * 100))}٪`}</Mut> : null}
        </View>
      </View>
    );
  if (l.phase === 'judging')
    return (
      <View style={s.row} accessible accessibilityLiveRegion="polite">
        <ActivityIndicator color={C.primaryTeal} />
        <Txt size={14.5} weight="semibold" style={{ flex: 1 }}>جارٍ فحص قراءتك…</Txt>
      </View>
    );
  if (l.live.stuck !== null)
    return (
      <View style={[s.row, s.stop]} accessible accessibilityLiveRegion="assertive">
        <View style={[s.dot, { backgroundColor: TASMEE_COLOR.red }]} />
        <Txt size={14} weight="semibold" color={TASMEE_COLOR.red} style={{ flex: 1, lineHeight: 22 }}>{STOPPED}</Txt>
      </View>
    );
  return (
    <View style={s.row} accessible accessibilityLabel="يسمعك الآن">
      <View style={s.dot} />
      <Txt size={14.5} weight="semibold" color={C.primaryTeal} style={{ flex: 1 }}>يسمعك الآن</Txt>
      <Txt size={16} weight="semibold" color={C.primaryTeal}>{minSec(l.now())}</Txt>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: C.picked },
  stop: { backgroundColor: '#f6dbd5' },
  dot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.primaryTeal600 },
});
