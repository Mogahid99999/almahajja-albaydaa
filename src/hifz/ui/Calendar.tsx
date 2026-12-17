/** Choosing a day: a month on the screen at a time, Saturday first, as a wall calendar. */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import { weekday } from '../engine/quran';
import { ar, dayDate, dayName, monthOf, monthTitle, monthDays, WEEK, WEEKDAYS } from '../model/words';
import { C, Chips, Ic, IconBtn, Mut, Sheet } from './kit';

/** As far ahead as a plan may begin. */
const AHEAD = 730;
const LETTERS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

export function DayField({ label, v, min, today, onPick }: { label: string; v: number; min: number; today: number; onPick: (d: number) => void }) {
  const [open, setOpen] = useState(false);
  const [m, setM] = useState(() => monthOf(v));
  const said = v === today ? 'اليوم' : v === today + 1 ? 'غدًا' : dayName(v);
  const pick = (d: number) => {
    setOpen(false);
    onPick(d);
  };
  const near = ([[today, 'اليوم'], [today + 1, 'غدًا'], [today + 7 - ((weekday(today) + 1) % 7), 'السبت القادم']] as const).filter(([d], i, L) => d >= min && L.findIndex(([x]) => x === d) === i);
  return (
    <View style={{ gap: 3 }}>
      <Mut>{label}</Mut>
      <Pressable onPress={() => { setM(monthOf(v)); setOpen(true); }} accessibilityRole="button" accessibilityLabel={`${label}: ${said}، ${dayDate(v)}`} style={({ pressed }) => [s.field, pressed && { opacity: 0.75 }]}>
        <View style={s.badge}><Ic name="calendar" size={18} /></View>
        <Txt size={15} weight="semibold">{said}</Txt>
        <Mut style={{ flex: 1 }} numberOfLines={1}>{dayDate(v)}</Mut>
        <Ic name="chevron-down" size={17} color={C.accentBrassMuted} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <Chips L={near} on={(d) => d === v} onPick={pick} />
        <Month m={m} v={v} min={min} max={min + AHEAD} today={today} onMonth={setM} onPick={pick} />
      </Sheet>
    </View>
  );
}

function Month({ m, v, min, max, today, onMonth, onPick }: { m: number; v: number; min: number; max: number; today: number; onMonth: (m: number) => void; onPick: (d: number) => void }) {
  const [first, n] = monthDays(m);
  const lead = (weekday(first) + 1) % 7;
  // Always six weeks, so that nothing moves under the finger from month to month.
  const cells = Array.from({ length: 42 }, (_, i) => (i >= lead && i < lead + n ? first + i - lead : null));
  return (
    <View style={s.month}>
      <View style={s.head}>
        <IconBtn icon="chevron-right" size={20} label="الشهر السابق" disabled={m <= monthOf(min)} onPress={() => onMonth(m - 1)} />
        <Txt weight="display" size={18} align="center" color={C.primaryTeal} style={{ flex: 1, lineHeight: 32 }} accessibilityLiveRegion="polite">{monthTitle(m)}</Txt>
        <IconBtn icon="chevron-left" size={20} label="الشهر التالي" disabled={m >= monthOf(max)} onPress={() => onMonth(m + 1)} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEK.map((d) => <View key={d} style={s.cell} accessible accessibilityLabel={WEEKDAYS[d]}><Txt size={13} weight="semibold" align="center" color={C.accentBrassMuted}>{LETTERS[d]}</Txt></View>)}
      </View>
      {[0, 1, 2, 3, 4, 5].map((w) => (
        <View key={w} style={{ flexDirection: 'row', height: 46 }}>
          {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
            if (d === null) return <View key={i} style={s.cell} />;
            const on = d === v;
            const off = d < min || d > max;
            return (
              <Pressable key={i} disabled={off} onPress={() => onPick(d)} accessibilityRole="button" accessibilityLabel={`${dayName(d)}، ${dayDate(d)}${d === today ? '، اليوم' : ''}`} accessibilityState={{ selected: on, disabled: off }} style={s.cell}>
                {({ pressed }) => (
                  <View style={[s.day, d === today && s.today, pressed && { backgroundColor: C.picked }, on && { backgroundColor: C.primaryTeal, borderColor: C.primaryTeal }]}>
                    <Txt size={16} weight={on || d === today ? 'semibold' : 'regular'} align="center" color={on ? C.onTealPrimary : off ? C.borderSand2 : C.textInk}>{ar(d - first + 1)}</Txt>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field, paddingHorizontal: 9 },
  badge: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.picked, alignItems: 'center', justifyContent: 'center' },
  month: { backgroundColor: C.field, borderRadius: 20, borderWidth: 1, borderColor: C.borderSand2, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 4 },
  head: { flexDirection: 'row', alignItems: 'center' },
  cell: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  today: { borderColor: C.accentBrass },
});
