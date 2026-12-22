/**
 * «رحلتي مع القرآن», a section of «رحلتي العلمية»: what was recorded, in short,
 * and the ways into it. A student who only reads sees reading, one who memorizes
 * sees memorization too, and a zero is not shown to anyone. It is absent while
 * the module is off.
 */
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Txt } from '@/components/ui';
import type { Badge } from '@/api/types';

import { planWeekdays, weekStart } from '../engine/metrics';
import { goalSentence, goalState } from '../model/goals';
import { quranJourney, type DayMark, type QuranJourney as Journey } from '../model/journey';
import { ar, cnt, dayName, nDays, nFaces } from '../model/words';
import { goalsOf, useHifz } from '../store';
import { useHifzOpen } from '../useHifzOpen';
import { to } from './go';
import { Bar, C, Ic, Li, Mut, type Icon } from './kit';

const SAID: Record<DayMark, string> = { done: 'أنجزت', rest: 'راحة', open: 'لم يأتِ بعد', none: 'بلا تسجيل' };
/** One line, true of the week as it is, that asks for nothing. */
export function cheer({ hifz, week, days }: Pick<Journey, 'hifz' | 'week' | 'days'>): string {
  if (!days) return 'صفحة من المصحف، أو آية تحفظها، بداية طيبة.';
  if (hifz && week.due && week.met >= week.due) return 'أتممت أيام خطتك هذا الأسبوع، تقبّل الله منك.';
  if (week.marks.includes('done')) return 'أسبوعك عامر بالقرآن، بارك الله لك فيه.';
  return 'القرآن بانتظارك متى تيسّر لك.';
}
export function recorded(j: Journey): string {
  if (j.share >= 1 - 1e-9) return 'القرآن كاملًا';
  const juz = j.wholeJuz ? cnt(j.wholeJuz, 'جزء كامل', 'جزءان كاملان', 'أجزاء كاملة', 'جزءًا كاملًا') : '';
  return [nFaces(j.pages), juz && `منها ${juz}`].filter(Boolean).join('، ');
}

export function QuranJourney({ badges }: { badges: readonly Badge[] | undefined }) {
  const open = useHifzOpen();
  const { events, docs, st, day } = useHifz();
  const j = useMemo(() => quranJourney({ events, docs, st, day }, planWeekdays(st)), [events, docs, st, day]);
  const goals = useMemo(() => goalsOf(docs).filter((g) => g.on && g.per === 'week').slice(0, 3).map((g) => ({ id: g.id, t: goalSentence(g), ...goalState(events, st, g, day) })), [events, docs, st, day]);
  const last = useMemo(() => badges?.filter((b) => b.category === 'quran' && b.earned).sort((x, y) => (y.earnedAt ?? '~').localeCompare(x.earnedAt ?? '~') || y.threshold - x.threshold)[0], [badges]);
  if (!open) return null;
  const enter = () => to('', { t: j.hifz ? 'mine' : 'now' });
  if (!j.days && !j.hifz)
    return (
      <View style={s.gap}>
        <Li icon="target" t="حفظ القرآن ومراجعته" d="وردك ومحفوظك وخططك في مكان واحد" onPress={enter} />
      </View>
    );
  const w = weekStart(day);
  const stats: [number, string, Icon, (() => void) | null][] = [
    [j.read, 'أيام القراءة', 'book-open', null],
    [j.memo, 'جلسات الحفظ', 'plus-circle', () => to('log')],
    [j.revs, 'جلسات المراجعة', 'refresh-cw', () => to('log')],
    [j.tests, 'جلسات التسميع', 'mic', () => to('log')],
    [j.exams, 'الاختبارات', 'edit-3', () => to('exams')],
    // Said only when it is not the same as the one beside it.
    [j.hifz && j.days !== j.read ? j.days : 0, 'أيام مع القرآن', 'calendar', null],
  ];
  return (
    <View style={s.gap}>
      <SectionTitle title="رحلتي مع القرآن" actionLabel={j.hifz ? 'محفوظي' : 'ابدأ الحفظ'} onAction={enter} />
      <Card style={{ gap: 12 }}>
        {j.pages > 0 ? (
          <Pressable onPress={enter} accessibilityRole="button" accessibilityLabel={`المسجّل من حفظك: ${recorded(j)}`} style={({ pressed }) => [{ gap: 7 }, pressed && { opacity: 0.8 }]}>
            <View style={s.line}>
              <View style={{ flex: 1 }}>
                <Mut>المسجّل من حفظك</Mut>
                <Txt size={16} weight="semibold" color={C.primaryTeal} style={{ lineHeight: 28 }}>{recorded(j)}</Txt>
              </View>
              <Txt size={14} weight="semibold" color={C.accentBrassMuted}>{j.share < 0.01 ? 'أقل من ١٪' : `${ar(Math.floor(j.share * 100))}٪`}</Txt>
            </View>
            {/* The thirty parts in their order, the first on the right. */}
            <View style={s.juz}>{j.juz.map((f, i) => <View key={i} style={s.cell}>{f > 0 ? <View style={{ width: `${Math.max(12, f * 100)}%`, height: 12, backgroundColor: f === 1 ? C.primaryTeal : C.primaryTeal600 }} /> : null}</View>)}</View>
          </Pressable>
        ) : null}
        <View style={{ gap: 6 }}>
          <View style={s.line}>
            <Txt size={14} weight="semibold" style={{ flex: 1 }}>هذا الأسبوع</Txt>
            <Mut>{j.hifz && j.week.due ? `${ar(j.week.met)} من ${nDays(j.week.due)} في خطتك` : j.week.read && !j.hifz ? `قرأت في ${nDays(j.week.read)}` : ''}</Mut>
          </View>
          <View style={s.week}>
            {j.week.marks.map((m, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center', gap: 3 }} accessible accessibilityLabel={`${dayName(w + i)}: ${SAID[m]}`}>
                <View style={[s.day, m === 'done' && { backgroundColor: C.okBg }, m === 'rest' && s.rest, w + i === day && s.today]}>
                  {m === 'done' ? <Ic name="check" size={14} color={C.okInk} /> : m === 'rest' ? <Txt size={10} color={C.textMuted}>راحة</Txt> : null}
                </View>
                <Txt size={10} color={w + i === day ? C.primaryTeal : C.textMuted} weight={w + i === day ? 'semibold' : 'regular'} numberOfLines={1} adjustsFontSizeToFit>{dayName(w + i).replace(/^ال/, '')}</Txt>
              </View>
            ))}
          </View>
        </View>
        {goals.map((g) => (
          <Pressable key={g.id} onPress={() => to('', { t: 'plans' })} accessibilityRole="button" accessibilityLabel={`${g.t}: ${g.text}`} style={({ pressed }) => [{ gap: 5 }, pressed && { opacity: 0.8 }]}>
            <View style={s.line}><Txt size={13.5} style={{ flex: 1 }}>{g.t}</Txt><Mut>{g.text}</Mut></View>
            <Bar f={g.max ? g.now / g.max : 0} />
          </Pressable>
        ))}
        <View style={s.stats}>
          {stats.filter(([n]) => n > 0).map(([n, t, icon, go]) => (
            <Pressable key={t} disabled={!go} onPress={go ?? undefined} accessibilityRole={go ? 'button' : undefined} accessible accessibilityLabel={`${t}: ${ar(n)}`} style={({ pressed }) => [s.stat, pressed && { opacity: 0.75 }]}>
              <Ic name={icon} size={15} color={C.accentBrassMuted} />
              <Txt size={15} weight="semibold" color={C.primaryTeal} tabular>{ar(n)}</Txt>
              <Txt size={12} color={C.textMuted}>{t}</Txt>
            </Pressable>
          ))}
        </View>
        {last ? (
          <View style={[s.line, s.badge]} accessible accessibilityLabel={`آخر وسام: ${last.titleAr}. ${last.descAr}`}>
            <Ic name="award" size={18} color={C.accentBrassMuted} />
            <View style={{ flex: 1 }}><Txt size={14} weight="semibold">{last.titleAr}</Txt><Mut>{last.descAr}</Mut></View>
          </View>
        ) : null}
        <Mut>{cheer(j)}</Mut>
      </Card>
    </View>
  );
}

const s = StyleSheet.create({
  gap: { marginBottom: 16 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  juz: { flexDirection: 'row', gap: 2 },
  cell: { flex: 1, height: 12, borderRadius: 3, overflow: 'hidden', backgroundColor: C.surfaceInset },
  week: { flexDirection: 'row', gap: 5 },
  day: { alignSelf: 'stretch', height: 30, borderRadius: 9, backgroundColor: C.surfaceInset, alignItems: 'center', justifyContent: 'center' },
  rest: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderSand },
  today: { borderWidth: 1.5, borderStyle: 'solid', borderColor: C.primaryTeal600 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, borderRadius: 11, paddingHorizontal: 10, backgroundColor: C.surfaceInset },
  badge: { borderTopWidth: 1, borderTopColor: C.borderSand, paddingTop: 10 },
});
