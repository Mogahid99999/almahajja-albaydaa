/**
 * The pieces of «القرآن الكريم» (admin): filters kept in the address, so a number
 * opens its details with the same period; KPI tiles that compare with the period
 * before; light SVG charts with a hover read-out and a table view.
 *
 * Colors (validated with the dataviz validator on #fbf7ed): teal #008a72, brass
 * #b87a2c, violet #7056b5, in that order and never cycled. One series: teal.
 */
import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';

import { Card, Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { colors, radius } from '@/constants/theme';
import type { QuranSpan } from '@/api/adminQuran';
import layout from '@/mushaf/data/layout.json';

import { dayOfIso, dayText, isoOf, makkahToday, n, pct, suraName } from './words';

export const SERIES = ['#008a72', '#b87a2c', '#7056b5'] as const;

// ── Filters in the address ──────────────────────────────────────────────────
export type Range = 'today' | '7' | '30' | 'all' | 'custom';
type Params = { r?: Range; from?: string; to?: string; who?: 'all' | 'reg' | 'guest'; pf?: '' | 'a' | 'i' | 'w' };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function spanOf(p: Params, today = makkahToday()): QuranSpan & { label: string } {
  const r = p.r ?? '30';
  const to = r === 'custom' && p.to && ISO.test(p.to) ? p.to : isoOf(today);
  const back = r === 'today' ? 0 : r === '7' ? 6 : r === '30' ? 29 : null;
  const from = r === 'custom' && p.from && ISO.test(p.from) ? p.from : back === null ? undefined : isoOf(dayOfIso(to) - back);
  const label = r === 'all' ? 'منذ الإطلاق' : from === to ? dayText(dayOfIso(to)) : `${dayText(dayOfIso(from ?? to), false)} – ${dayText(dayOfIso(to))}`;
  return { from, to, who: p.who ?? 'all', pf: p.pf ?? '', label };
}

/** The filters as the address holds them, and links that keep them. */
export function useQuranFilters() {
  const raw = useLocalSearchParams<Record<string, string>>();
  const router = useRouter();
  const params: Params = { r: (raw.r as Range) ?? '30', from: raw.from, to: raw.to, who: (raw.who as Params['who']) ?? 'all', pf: (raw.pf as Params['pf']) ?? '' };
  const span = useMemo(() => spanOf(params), [params.r, params.from, params.to, params.who, params.pf]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = Object.fromEntries(Object.entries(params).filter(([, v]) => v)) as Record<string, string>;
  return {
    raw,
    params,
    span: { from: span.from, to: span.to, who: span.who, pf: span.pf } as QuranSpan,
    label: span.label,
    set: (x: Partial<Params> & Record<string, string | undefined>) => router.setParams(x as never),
    /** To the details, with the same period and who. */
    open: (pathname: string, more: Record<string, string | number | undefined> = {}) =>
      router.push({ pathname, params: { ...keep, ...Object.fromEntries(Object.entries(more).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])) } } as Href),
  };
}

export function Pills<K extends string>({ items, value, onPick, small }: { items: readonly (readonly [K, string])[]; value: K; onPick: (k: K) => void; small?: boolean }) {
  return (
    <View style={s.pills}>
      {items.map(([k, label]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={[s.pill, small && s.pillSmall, on && s.pillOn]}>
            <Txt size={small ? 11.5 : 12.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.onTealPrimary : colors.textSlate}>{label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Filters({ who = true, platform = true }: { who?: boolean; platform?: boolean }) {
  const f = useQuranFilters();
  const [from, setFrom] = useState(f.params.from ?? f.span.from ?? '');
  const [to, setTo] = useState(f.params.to ?? f.span.to ?? '');
  const custom = f.params.r === 'custom';
  return (
    <View style={s.filters}>
      <Pills
        items={[['today', 'اليوم'], ['7', 'آخر ٧ أيام'], ['30', 'آخر ٣٠ يومًا'], ['all', 'منذ الإطلاق'], ['custom', 'فترة مخصصة']] as const}
        value={f.params.r ?? '30'}
        onPick={(r) => f.set({ r, ...(r === 'custom' ? { from: f.span.from ?? isoOf(makkahToday() - 29), to: f.span.to } : { from: undefined, to: undefined }) })}
      />
      {custom ? (
        <View style={s.custom}>
          <Txt size={12} color={colors.textMuted}>من</Txt>
          <TextInput value={from} onChangeText={setFrom} placeholder="2026-12-01" style={s.date} accessibilityLabel="من تاريخ" />
          <Txt size={12} color={colors.textMuted}>إلى</Txt>
          <TextInput value={to} onChangeText={setTo} placeholder="2026-12-31" style={s.date} accessibilityLabel="إلى تاريخ" />
          <Pressable onPress={() => ISO.test(from) && ISO.test(to) && f.set({ from, to })} style={[s.pill, s.pillOn]} accessibilityRole="button">
            <Txt size={12.5} weight="semibold" color={colors.onTealPrimary}>عرض</Txt>
          </Pressable>
        </View>
      ) : null}
      {who || platform ? (
        <View style={s.custom}>
          {who ? <Pills small items={[['all', 'الجميع'], ['reg', 'المسجّلون'], ['guest', 'الزوار']] as const} value={f.params.who ?? 'all'} onPick={(w) => f.set({ who: w })} /> : null}
          {platform ? <Pills small items={[['', 'كل المنصات'], ['a', 'أندرويد'], ['i', 'آيفون'], ['w', 'الويب']] as const} value={f.params.pf ?? ''} onPick={(pf) => f.set({ pf })} /> : null}
        </View>
      ) : null}
    </View>
  );
}

// ── Frames ──────────────────────────────────────────────────────────────────
export function Section({ title, hint, right, children, style }: { title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode; style?: ViewStyle }) {
  return (
    <Card style={StyleSheet.flatten([s.section, style])}>
      <View style={s.sectionHead}>
        <View style={{ flex: 1 }}>
          <Txt weight="semibold" size={14.5} color={colors.textInk}>{title}</Txt>
          {hint ? <Txt size={11.5} color={colors.textGhost} style={{ marginTop: 2 }}>{hint}</Txt> : null}
        </View>
        {right}
      </View>
      {children}
    </Card>
  );
}
export const Grid = ({ children, min = 300 }: { children: React.ReactNode; min?: number }) => {
  const { width } = useWindowDimensions();
  return <View style={[s.grid, { flexDirection: width >= min * 2 + 300 ? 'row' : 'column' }]}>{children}</View>;
};
export const Col = ({ children }: { children: React.ReactNode }) => <View style={s.col}>{children}</View>;

export function Loading({ q }: { q: { isLoading: boolean; error: unknown; refetch: () => unknown } }) {
  if (q.isLoading) return <ActivityIndicator color={colors.primaryTeal} style={{ marginVertical: 40 }} />;
  if (q.error)
    return (
      <Card style={s.section}>
        <Txt size={13} color={colors.stateDanger}>تعذّر تحميل البيانات.</Txt>
        <Pressable onPress={() => void q.refetch()} style={[s.pill, { alignSelf: 'flex-start', marginTop: 8 }]}><Txt size={12.5}>أعد المحاولة</Txt></Pressable>
      </Card>
    );
  return null;
}
export const Note = ({ children }: { children: React.ReactNode }) => <Txt size={11.5} color={colors.textGhost} style={{ lineHeight: 18 }}>{children}</Txt>;
export const Empty = ({ t = 'لا بيانات في هذه الفترة.' }: { t?: string }) => <Txt size={12.5} color={colors.textGhost} style={{ paddingVertical: 12 }}>{t}</Txt>;

// ── KPI ─────────────────────────────────────────────────────────────────────
export function Delta({ cur, prev }: { cur: number; prev: number | undefined }) {
  if (prev === undefined) return null;
  if (!prev) return <Txt size={11} color={colors.textGhost}>{cur ? 'جديد في هذه الفترة' : 'كالفترة السابقة'}</Txt>;
  const d = Math.round(((cur - prev) / prev) * 100);
  return <Txt size={11} color={colors.textFaint}>{d === 0 ? 'كالفترة السابقة' : `${d > 0 ? '▲' : '▼'} ${n(Math.abs(d))}٪ عن الفترة السابقة`}</Txt>;
}
export function Kpi({ label, value, text, prev, hint, onPress, big }: { label: string; value?: number | null; text?: string; prev?: number; hint?: string; onPress?: () => void; big?: boolean }) {
  const body = (
    <Card style={big ? StyleSheet.flatten([s.kpi, s.kpiBig]) : s.kpi}>
      <Txt size={12} color={colors.textMuted}>{label}</Txt>
      <Txt weight="display" size={big ? 30 : 24} color={colors.primaryTeal} style={{ lineHeight: big ? 40 : 32 }}>{text ?? n(value)}</Txt>
      {value != null ? <Delta cur={value} prev={prev} /> : null}
      {hint ? <Txt size={10.5} color={colors.textGhost}>{hint}</Txt> : null}
      {onPress ? <Feather name="chevron-left" size={14} color={colors.textGhost} style={s.kpiGo} /> : null}
    </Card>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={`${label}: التفاصيل`} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.kpiWrap, hovered && { opacity: 0.85 }]}>
      {body}
    </Pressable>
  ) : (
    <View style={s.kpiWrap}>{body}</View>
  );
}
export const KpiRow = ({ children }: { children: React.ReactNode }) => <View style={s.kpiRow}>{children}</View>;

// ── Bars, funnel ────────────────────────────────────────────────────────────
export type Bar = { key: string; label: string; value: number; sub?: string; onPress?: () => void };
export function Bars({ rows, color = SERIES[0], unit }: { rows: Bar[]; color?: string; unit?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <Empty />;
  return (
    <View style={{ gap: 8 }}>
      {rows.map((r) => (
        <Pressable key={r.key} onPress={r.onPress} disabled={!r.onPress} accessibilityRole={r.onPress ? 'link' : undefined} style={s.barRow}>
          <View style={s.barLabel}>
            <Txt size={12.5} color={colors.textInk} numberOfLines={1}>{r.label}</Txt>
            {r.sub ? <Txt size={10.5} color={colors.textGhost} numberOfLines={1}>{r.sub}</Txt> : null}
          </View>
          <View style={s.barTrack}>
            <View style={[s.barFill, { width: `${Math.max(1.5, (r.value / max) * 100)}%`, backgroundColor: color }]} />
          </View>
          <Txt size={12.5} weight="semibold" color={colors.textInk} style={s.barValue}>{unit ? unit(r.value) : n(r.value)}</Txt>
          {r.onPress ? <Feather name="chevron-left" size={13} color={colors.textGhost} /> : <View style={{ width: 13 }} />}
        </Pressable>
      ))}
    </View>
  );
}
export function Funnel({ steps }: { steps: { label: string; value: number; onPress?: () => void }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return (
    <View style={{ gap: 10 }}>
      {steps.map((x, i) => (
        <Pressable key={x.label} onPress={x.onPress} disabled={!x.onPress} accessibilityRole={x.onPress ? 'link' : undefined}>
          <View style={s.funnelHead}>
            <Txt size={12.5} color={colors.textInk}>{x.label}</Txt>
            <Txt size={12.5} weight="semibold" color={colors.textInk}>
              {n(x.value)}
              <Txt size={11} color={colors.textGhost}>{i ? `  ${pct(x.value, steps[i - 1].value)} من السابقة` : ''}</Txt>
            </Txt>
          </View>
          <View style={s.barTrack}>
            <View style={[s.barFill, { width: `${Math.max(1.5, (x.value / top) * 100)}%`, backgroundColor: SERIES[0], opacity: 1 - i * 0.15 }]} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

// ── Time series ─────────────────────────────────────────────────────────────
export type Series = { name: string; values: number[] };
/** Days on the x axis, a gap-free day list; one y axis. Hover (or tap) reads a day; a table shows them all. */
export function Lines({ days, series, height = 180, onDay }: { days: number[]; series: Series[]; height?: number; onDay?: (day: number) => void }) {
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...series.flatMap((x) => x.values));
  const top = niceTop(max);
  const pad = { l: 8, r: 34, t: 10, b: 22 };
  const iw = Math.max(1, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const X = (i: number) => pad.l + (days.length < 2 ? iw / 2 : (iw * i) / (days.length - 1));
  const Y = (v: number) => pad.t + ih - (v / top) * ih;
  if (!days.length) return <Empty />;
  const step = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(iw / 70))));
  return (
    <View>
      {series.length > 1 ? (
        <View style={s.legend}>
          {series.map((x, i) => (
            <View key={x.name} style={s.legendItem}>
              <View style={[s.swatch, { backgroundColor: SERIES[i] }]} />
              <Txt size={11.5} color={colors.textSlate}>{x.name}</Txt>
            </View>
          ))}
        </View>
      ) : null}
      {table ? (
        <DataTable cols={['اليوم', ...series.map((x) => x.name)]} rows={days.map((d, i) => [dayText(d), ...series.map((x) => n(x.values[i]))]).reverse()} />
      ) : (
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
          {w > 0 ? (
            <Svg width={w} height={height}>
              {[0, 0.5, 1].map((f) => (
                <Line key={f} x1={pad.l} x2={pad.l + iw} y1={Y(top * f)} y2={Y(top * f)} stroke={colors.borderHair} strokeWidth={1} />
              ))}
              {at !== null ? <Line x1={X(at)} x2={X(at)} y1={pad.t} y2={pad.t + ih} stroke={colors.textGhost} strokeWidth={1} strokeDasharray="3 3" /> : null}
              {series.map((x, k) =>
                days.length === 1 ? (
                  <Rect key={x.name} x={X(0) - 4 + k * 10} y={Y(x.values[0])} width={8} height={Math.max(1, pad.t + ih - Y(x.values[0]))} rx={2} fill={SERIES[k]} />
                ) : (
                  <Path key={x.name} d={x.values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('')} stroke={SERIES[k]} strokeWidth={2} fill="none" strokeLinejoin="round" />
                ),
              )}
            </Svg>
          ) : null}
          {/* Axis labels as text (Arabic digits, the app's font). */}
          {[0, 0.5, 1].map((f) => (
            <Txt key={f} size={10} color={colors.textGhost} style={[s.yLabel, { top: Y(top * f) - 7 }]}>{n(top * f)}</Txt>
          ))}
          {days.map((d, i) => ((i % step === 0 && days.length - 1 - i >= step * 0.7) || i === days.length - 1) && w ? (
            <Txt key={d} size={10} color={colors.textGhost} style={[s.xLabel, { left: Math.min(w - 60, Math.max(0, X(i) - 30)) }]}>{dayText(d, false)}</Txt>
          ) : null)}
          {/* Hit areas wider than the line: hover on the web, a tap on a phone. */}
          <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', direction: 'ltr', left: pad.l, right: pad.r }]}>
            {days.map((d, i) => (
              <Pressable key={d} style={{ flex: 1 }} onHoverIn={() => setAt(i)} onHoverOut={() => setAt((x) => (x === i ? null : x))}
                onPress={() => (onDay ? onDay(d) : setAt(i))} accessibilityLabel={`${dayText(d)}: ${series.map((x) => `${x.name} ${n(x.values[i])}`).join('، ')}`} />
            ))}
          </View>
          {at !== null ? (
            <View pointerEvents="none" style={[s.tip, { left: Math.min(Math.max(0, X(at) - 80), w - 170) }]}>
              <Txt size={11.5} weight="semibold" color={colors.textInk}>{dayText(days[at])}</Txt>
              {series.map((x, k) => (
                <View key={x.name} style={s.legendItem}>
                  <View style={[s.swatch, { backgroundColor: SERIES[k] }]} />
                  <Txt size={11.5} color={colors.textSlate}>{x.name}: {n(x.values[at])}</Txt>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
      <Pressable onPress={() => setTable((t) => !t)} style={s.tableToggle} accessibilityRole="button">
        <Txt size={11.5} color={colors.primaryTeal}>{table ? 'عرض كرسم' : 'عرض كجدول'}</Txt>
      </Pressable>
    </View>
  );
}
function niceTop(v: number): number {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= v) ?? v;
}
/** Every day of the period, with zeros where nothing was recorded. */
export function fillDays<T extends readonly (number | null)[]>(rows: T[], from: number, to: number, width: number): { days: number[]; cols: number[][] } {
  const by = new Map(rows.map((r) => [r[0], r]));
  const lo = Math.max(from, to - 365);
  const days = Array.from({ length: Math.max(0, to - lo + 1) }, (_, i) => lo + i);
  return { days, cols: Array.from({ length: width }, (_, c) => days.map((d) => Number(by.get(d)?.[c + 1] ?? 0))) };
}

// ── Suras ───────────────────────────────────────────────────────────────────
const SURAS = layout.S as unknown as [number, number, string, number][];
export const suraAyat = (s: number): number => SURAS[s - 1]?.[1] ?? 0;
/** 114 cells, darker for more. `share`: of the sura's own ayat (a student's map) or of the highest value. */
export function SuraMap({ values, share, onPress, label }: { values: number[]; share?: boolean; onPress?: (sura: number) => void; label: (sura: number, v: number) => string }) {
  const max = Math.max(1, ...values);
  return (
    <View style={s.map}>
      {values.map((v, i) => {
        const f = share ? v / Math.max(1, suraAyat(i + 1)) : v / max;
        return (
          <Pressable key={i} onPress={onPress ? () => onPress(i + 1) : undefined} disabled={!onPress} accessibilityLabel={label(i + 1, v)}
            style={[s.cell, { backgroundColor: v ? mix(f) : colors.surfaceTrack }]}>
            <Txt size={9} color={f > 0.55 ? colors.onTealPrimary : colors.textFaint}>{n(i + 1)}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
/** One hue, light to dark (sequential): teal over the card. */
const mix = (f: number): string => {
  const a = [0xfb, 0xf7, 0xed];
  const b = [0x00, 0x6b, 0x58];
  const t = 0.18 + 0.82 * Math.min(1, Math.max(0, f));
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
};
export const suraLabel = (s: number): string => `${n(s)}. ${suraName(s - 1)}`;

// ── Tables, pages ───────────────────────────────────────────────────────────
export function DataTable({ cols, rows, onRow, widths }: { cols: string[]; rows: (string | React.ReactNode)[][]; onRow?: (i: number) => void; widths?: number[] }) {
  if (!rows.length) return <Empty />;
  const W = (i: number) => widths?.[i] ?? (i === 0 ? 170 : 110);
  return (
    <ScrollView horizontal contentContainerStyle={{ minWidth: '100%' }}>
      <View style={{ minWidth: '100%' }}>
        <View style={[s.tr, s.th]}>
          {cols.map((c, i) => <Txt key={c} size={11.5} weight="semibold" color={colors.textMuted} style={{ width: W(i), flexGrow: i === 0 ? 1 : 0 }}>{c}</Txt>)}
        </View>
        {rows.map((r, k) => (
          <Pressable key={k} onPress={onRow ? () => onRow(k) : undefined} disabled={!onRow} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.tr, hovered && onRow && { backgroundColor: colors.bgSandRaised }]}>
            {r.map((c, i) => (
              <View key={i} style={{ width: W(i), flexGrow: i === 0 ? 1 : 0 }}>
                {typeof c === 'string' ? <Txt size={12.5} color={i === 0 ? colors.textInk : colors.textSlate} numberOfLines={2}>{c}</Txt> : c}
              </View>
            ))}
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
export function Pager({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (p: number) => void }) {
  const last = Math.max(0, Math.ceil(total / size) - 1);
  return (
    <View style={s.pager}>
      <Txt size={12} color={colors.textMuted}>{`${n(total ? page * size + 1 : 0)}–${n(Math.min(total, (page + 1) * size))} من ${n(total)}`}</Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable disabled={page <= 0} onPress={() => onPage(page - 1)} style={[s.pill, page <= 0 && { opacity: 0.4 }]} accessibilityRole="button"><Txt size={12}>السابق</Txt></Pressable>
        <Pressable disabled={page >= last} onPress={() => onPage(page + 1)} style={[s.pill, page >= last && { opacity: 0.4 }]} accessibilityRole="button"><Txt size={12}>التالي</Txt></Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { paddingVertical: 7, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderSand, backgroundColor: colors.surfaceWhite },
  pillSmall: { paddingVertical: 5, paddingHorizontal: 10 },
  pillOn: { backgroundColor: colors.primaryTeal, borderColor: colors.primaryTeal },
  filters: { gap: 10, marginBottom: 12 },
  custom: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  date: { width: 120, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.input, backgroundColor: colors.surfaceWhite, fontSize: 13 },
  section: { padding: 16, gap: 12, marginBottom: 12 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  grid: { gap: 12 },
  col: { flex: 1, minWidth: 0 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 },
  kpiWrap: { flexGrow: 1, flexBasis: 160 },
  kpi: { padding: 14, gap: 2, minHeight: 96 },
  kpiBig: { minHeight: 110 },
  kpiGo: { position: 'absolute', top: 14, left: 12 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { width: 150 },
  barTrack: { flex: 1, height: 10, borderRadius: 4, backgroundColor: colors.surfaceTrack, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 4 },
  barValue: { minWidth: 56, textAlign: 'left' },
  funnelHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  yLabel: { position: 'absolute', right: 0, width: 32, textAlign: 'left' },
  xLabel: { position: 'absolute', bottom: 0, width: 60, textAlign: 'center' },
  tip: { position: 'absolute', top: 4, width: 170, padding: 8, gap: 3, borderRadius: radius.sm, backgroundColor: colors.surfaceWhite, borderWidth: 1, borderColor: colors.borderSand },
  tableToggle: { alignSelf: 'flex-start', marginTop: 6, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceInset },
  map: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  cell: { width: 30, height: 24, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: colors.borderHair },
  th: { borderBottomColor: colors.borderSand },
  pager: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
});
