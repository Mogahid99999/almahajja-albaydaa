/** Under the text while the app listens: what it is doing now, in one line. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { TASMEE_COLOR } from '@/tasmee/colors';
import { RIWAYA } from '@/tasmee/explain';
import { useRemote } from '@/tasmee/remote';
import type { Listen } from '@/tasmee/useListen';

import { ar, minSec } from '../../model/words';
import { C, Mut } from '../kit';
import { READY, STOPPED, STOPPED_HOLD } from './texts';


/** Before the take, when the student chose to begin it himself. */
export function ListenReady() {
  const own = useRemote((r) => r.now.texts.ready);
  return (
    <View style={s.row}>
      <View style={[s.dot, { backgroundColor: C.textMuted }]} />
      <View style={{ flex: 1 }}>
        <Txt size={14} weight="semibold" style={{ lineHeight: 22 }}>{own ?? READY}</Txt>
        <Mut size={12}>{RIWAYA}</Mut>
      </View>
    </View>
  );
}

export const CUT = 'تعذّر الاتصال الآن. يكمل التنزيل وحده حين يعود.';
export const DISPUTE = 'قرأتها صحيحة';
export function ListenStatus({ l, hold }: { l: Listen; hold?: boolean }) {
  const stop = useRemote((r) => r.now.texts.stop);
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
          {l.waiting ? <Mut>{CUT}</Mut> : l.progress !== null && l.progress < 1 ? <Mut>{`يُنزَّل مرة واحدة ثم يعمل دون إنترنت: ${ar(Math.floor(l.progress * 100))}٪`}</Mut> : <Mut size={12}>{RIWAYA}</Mut>}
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
      <View style={[s.row, s.stop]}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 }} accessible accessibilityLiveRegion="assertive">
          <View style={[s.dot, { backgroundColor: TASMEE_COLOR.red }]} />
          <Txt size={14} weight="semibold" color={TASMEE_COLOR.red} style={{ flex: 1, lineHeight: 22 }}>{stop ?? (hold ? STOPPED_HOLD : STOPPED)}</Txt>
        </View>
        {/* The app may have heard wrong: the decision is his, and the word is not held against him. */}
        <Pressable onPress={l.dispute} accessibilityRole="button" accessibilityLabel={DISPUTE} accessibilityHint="تظهر الكلمة وتكمل، ولا تُحسب عليك" hitSlop={8} style={({ pressed }) => [s.right, pressed && { opacity: 0.7 }]}>
          <Txt size={13} weight="semibold" color={C.primaryTeal}>{DISPUTE}</Txt>
        </Pressable>
      </View>
    );
  return (
    <View style={s.row} accessible accessibilityLabel="يسمعك الآن">
      <View style={s.dot} />
      <View style={{ flex: 1 }}>
        <Txt size={14.5} weight="semibold" color={C.primaryTeal}>يسمعك الآن</Txt>
        <Mut size={12}>{RIWAYA}</Mut>
      </View>
      <Txt size={16} weight="semibold" color={C.primaryTeal}>{minSec(l.now())}</Txt>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: C.picked },
  stop: { backgroundColor: '#f6dbd5' },
  right: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 18, backgroundColor: C.field },
  dot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.primaryTeal600 },
});
