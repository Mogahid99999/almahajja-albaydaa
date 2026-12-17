/**
 * The pieces every memorization screen is made of (prototype F: d.css + f.css).
 * Nothing pressable is smaller than 44 dp high, and every press has a name.
 */
import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { BackHandler, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { BOTTOM_NAV_CLEARANCE } from '@/components/navigation/BottomNavBar';
import { SheetModal, Txt, type TxtProps } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { colors, fonts } from '@/constants/theme';
import { useMiniPlayerPad } from '@/hooks/useMiniPlayerPad';

import { ar, dayDate, dayName, EVERY_DAY, WEEK, WEEKDAYS } from '../model/words';

export type Icon = keyof typeof Feather.glyphMap;
export const C = { ...colors, paper: '#f8f1e1', field: '#fffdf7', picked: '#dbe8e1', hint: '#f1e3c1', hintInk: '#5b431b', bad: '#9b3f2e', okInk: '#17663f', okBg: '#d8e8dc' };

export function Ic({ name, size = 20, color = C.primaryTeal }: { name: Icon; size?: number; color?: string }) {
  return <Feather name={name} size={size} color={color} />;
}

// ── Words ──
export const H3 = ({ children, style }: { children: ReactNode; style?: TxtProps['style'] }) => (
  <Txt weight="display" size={18} color={C.primaryTeal} style={[{ lineHeight: 30 }, style]} accessibilityRole="header">{children}</Txt>
);
export const P = ({ children, style, ...x }: TxtProps) => <Txt size={14.5} style={[{ lineHeight: 24 }, style]} {...x}>{children}</Txt>;
export const Mut = ({ children, style, ...x }: TxtProps) => <Txt size={13} color={C.textMuted} style={[{ lineHeight: 21 }, style]} {...x}>{children}</Txt>;

/**
 * Words in a box as wide as themselves. Android sometimes measures such a line a
 * pixel short and drops its last word («كل المتشابهات» → «كل»), so an unseen copy
 * makes the box and the words are drawn over it with room to spare.
 */
export function Fit({ children, style, ...x }: TxtProps) {
  return (
    <View style={{ flexShrink: 1 }}>
      <Txt {...x} style={[style, { opacity: 0 }]} accessibilityElementsHidden importantForAccessibility="no">{children}</Txt>
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: -6, right: -6 }}><Txt {...x} align="center" style={style}>{children}</Txt></View>
    </View>
  );
}

// ── The screen ──
export const useTop = () => {
  const { top } = useSafeAreaInsets();
  return Platform.OS === 'android' ? Math.max(top, StatusBar.currentHeight ?? 0) : top;
};
/** Android's back button does what the screen's own does. */
export function useBack(onBack: () => void): void {
  const live = useRef(onBack);
  live.current = onBack;
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        live.current();
        return true;
      });
      return () => sub.remove();
    }, []),
  );
}
export function Head({ title, sub, onBack, end, paper }: { title: string; sub?: string; onBack: () => void; end?: ReactNode; paper?: boolean }) {
  return (
    <View style={[s.head, { paddingTop: useTop() + 4 }, paper && { backgroundColor: C.paper }]}>
      <IconBtn icon="chevron-right" label="رجوع" onPress={onBack} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt weight="display" size={21} color={C.primaryTeal} numberOfLines={1} style={{ lineHeight: 36 }} accessibilityRole="header">{title}</Txt>
        {sub ? <Mut size={12.5} numberOfLines={1}>{sub}</Mut> : null}
      </View>
      {end}
    </View>
  );
}
/** `bar`: the app's bottom bar is on this screen. */
export function Page({ head, children, foot, bar, scrollRef, gap = 12 }: { head?: ReactNode; children: ReactNode; foot?: ReactNode; bar?: boolean; scrollRef?: Ref<ScrollView>; gap?: number }) {
  const { bottom } = useSafeAreaInsets();
  const mini = useMiniPlayerPad();
  const under = bar ? mini + BOTTOM_NAV_CLEARANCE + bottom : 0;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bgSand }} behavior="padding">
      {head}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 8, gap, paddingBottom: 20 + (foot ? 0 : under || bottom) }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {foot ? <View style={[s.foot, { paddingBottom: 12 + (under || bottom) }]}>{foot}</View> : null}
    </KeyboardAvoidingView>
  );
}

// ── Pressing ──
const pressed = ({ pressed: p }: { pressed: boolean }) => p && { opacity: 0.75 };
export function IconBtn({ icon, label, onPress, color = C.primaryTeal, size = 22, style, disabled }: { icon: Icon; label: string; onPress: () => void; color?: string; size?: number; style?: ViewStyle; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} style={(x) => [s.ib, pressed(x), disabled && { opacity: 0.3 }, style]}>
      <Ic name={icon} size={size} color={color} />
    </Pressable>
  );
}
export function Btn({ t, onPress, icon, soft, brass, outline, big, off, bad, label, style, expanded }: {
  t: string; onPress: () => void; icon?: Icon; soft?: boolean; brass?: boolean; outline?: boolean; big?: boolean; off?: boolean; bad?: boolean; label?: string; style?: ViewStyle; expanded?: boolean;
}) {
  const ink = brass ? '#16241f' : soft ? C.primaryTeal : C.onTealPrimary;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label ?? t}
      accessibilityState={{ disabled: !!off, ...(expanded === undefined ? {} : { expanded }) }}
      style={(x) => [
        s.btn, big && { minHeight: 52 },
        { backgroundColor: brass ? C.accentBrass : soft ? C.surfaceInset : C.primaryTeal },
        outline && { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#7fa59b' },
        bad && { backgroundColor: C.bad }, off && { opacity: 0.4 }, pressed(x), style,
      ]}
    >
      {icon ? <Ic name={icon} size={18} color={ink} /> : null}
      <Fit size={big ? 16.5 : 15} weight="semibold" color={ink} style={{ lineHeight: 25 }}>{t}</Fit>
    </Pressable>
  );
}
/** A small action in a soft pill. Inside a row that is pressed as a whole, the pill alone. */
export const Tag = ({ t, bad, color }: { t: string; bad?: boolean; /** On a dark ground. */ color?: string }) => (
  <View style={[s.tag, bad && { backgroundColor: '#f4e2da' }, !!color && { backgroundColor: 'rgba(236,210,156,0.16)' }]}>
    <Fit size={14} weight="semibold" color={color ?? (bad ? C.bad : C.primaryTeal)} style={{ lineHeight: 22 }}>{t}</Fit>
  </View>
);
export function Link({ t, onPress, bad, color, align = 'center' }: { t: string; onPress: () => void; bad?: boolean; color?: string; align?: 'center' | 'right' }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t} style={(x) => [s.link, { alignSelf: align === 'center' ? 'center' : 'flex-start' }, pressed(x)]}>
      <Tag t={t} bad={bad} color={color} />
    </Pressable>
  );
}
export const Two = ({ children }: { children: ReactNode }) => <View style={s.two}>{children}</View>;

// ── Containers ──
export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>;
export function Dot({ icon, bg = C.surfaceInset, ink = C.primaryTeal }: { icon: Icon; bg?: string; ink?: string }) {
  return <View style={[s.dot, { backgroundColor: bg }]}><Ic name={icon} size={18} color={ink} /></View>;
}
/** A row that opens something. `lead`: a word in front of the explanation, stressed. */
export function Li({ t, d, lead, icon, onPress, end }: { t: string; d?: string; lead?: string; icon?: Icon; onPress: () => void; end?: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[t, lead, d].filter(Boolean).join('، ')} style={(x) => [s.li, pressed(x)]}>
      {icon ? <Dot icon={icon} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={15.5} weight="medium" style={{ lineHeight: 25 }}>{t}</Txt>
        {d || lead ? (
          <Mut>{lead ? <Txt size={13} weight="semibold" color={C.accentBrassMuted}>{`${lead} `}</Txt> : null}{d}</Mut>
        ) : null}
      </View>
      {end ?? <Ic name="chevron-left" size={19} color={C.accentBrassMuted} />}
    </Pressable>
  );
}
/** A section opened when needed; its title says the present value. */
export function Fold({ t, d, open, onToggle, children }: { t: string; d?: string; open: boolean; onToggle: () => void; children: () => ReactNode }) {
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={d ? `${t}، ${d}` : t} accessibilityState={{ expanded: open }} style={(x) => [s.foldHead, pressed(x)]}>
        <View style={{ flex: 1 }}>
          <Txt size={15.5} weight="semibold" style={{ lineHeight: 25 }}>{t}</Txt>
          {d ? <Mut>{d}</Mut> : null}
        </View>
        <Ic name={open ? 'chevron-up' : 'chevron-down'} size={19} color={C.accentBrassMuted} />
      </Pressable>
      {open ? <View style={{ gap: 10, paddingBottom: 12 }}>{children()}</View> : null}
    </Card>
  );
}
/** Sections of which one is open at a time. */
export function useFolds(first = '') {
  const [k, setK] = useState(first);
  return { is: (x: string) => ({ open: k === x, onToggle: () => setK(k === x ? '' : x) }), open: k, set: setK };
}
export const Row = ({ t, d, children }: { t: string; d?: string; children: ReactNode }) => (
  <View style={s.row}>
    <View style={{ flex: 1 }}><P>{t}</P>{d ? <Mut>{d}</Mut> : null}</View>
    {children}
  </View>
);
export const Hint = ({ t, icon = 'info', size = 14 }: { t: string; icon?: Icon; size?: number }) => (
  <View style={s.hint} accessibilityLiveRegion="polite">
    <Ic name={icon} size={17} color={C.hintInk} />
    <Txt size={size} color={C.hintInk} style={{ flex: 1, lineHeight: 22 }}>{t}</Txt>
  </View>
);
export const Line = ({ t, v, sw, sub, dim }: { t: string; v: string; sw?: string; sub?: string; dim?: boolean }) => (
  <View style={[s.line, dim && { opacity: 0.6 }]}>
    {sw ? <View style={[s.sw, { backgroundColor: sw }]} /> : null}
    <View style={{ flex: 1 }}><P>{t}</P>{sub ? <Mut>{sub}</Mut> : null}</View>
    <View style={{ maxWidth: '50%' }}><Fit size={14} weight="medium">{v}</Fit></View>
  </View>
);

// ── Choosing ──
/** One of a few, side by side. */
export function Seg<K extends string | number>({ L, v, onPick, dark }: { L: readonly (readonly [K, string])[]; v: K | null; onPick: (k: K) => void; dark?: boolean }) {
  return (
    <View style={[s.seg, dark && { backgroundColor: '#173a34' }]} accessibilityRole="radiogroup">
      {L.map(([k, t]) => {
        const on = k === v;
        return (
          <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="radio" accessibilityLabel={t} accessibilityState={{ checked: on }} style={[s.segBtn, on && { backgroundColor: dark ? C.onTealPrimary : C.primaryTeal }]}>
            <Txt size={14} weight={on ? 'semibold' : 'regular'} align="center" style={{ alignSelf: 'stretch' }} color={on ? (dark ? C.primaryTealDeep : C.onTealPrimary) : dark ? '#dfe7e3' : C.textSlate}>{t}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
/** Choices that wrap; chosen ones carry a check beside their colour. */
export function Chips<K extends string | number>({ L, on, onPick, wide }: { L: readonly (readonly [K, string])[]; on: (k: K) => boolean; onPick: (k: K) => void; wide?: boolean }) {
  return (
    <View style={[s.chips, wide && { flexDirection: 'column' }]}>
      {L.map(([k, t]) => {
        const is = on(k);
        return (
          <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="button" accessibilityLabel={t} accessibilityState={{ selected: is }} style={(x) => [s.chip, wide && { justifyContent: 'flex-start' }, is && s.chipOn, pressed(x)]}>
            {is ? <Ic name="check" size={15} color={C.onTealPrimary} /> : null}
            <Fit size={14.5} color={is ? C.onTealPrimary : C.textInk}>{t}</Fit>
          </Pressable>
        );
      })}
    </View>
  );
}
export function Step({ v, onStep, name, tight }: { v: string; tight?: boolean; onStep: (by: 1 | -1) => void; /** What is counted. */ name: string }) {
  return (
    <View style={s.step} accessible={false}>
      <IconBtn icon="minus" size={18} label={`أنقص ${name}`} onPress={() => onStep(-1)} />
      <View style={{ minWidth: tight ? 46 : 62, maxWidth: tight ? 70 : 110, alignItems: 'center' }} accessibilityLiveRegion="polite"><Fit size={14.5} weight="semibold">{v}</Fit></View>
      <IconBtn icon="plus" size={18} label={`زد ${name}`} onPress={() => onStep(1)} />
    </View>
  );
}
/** A switch drawn here, so the whole row is one press. */
export function Tog({ on, t, d, onToggle }: { on: boolean; t: string; d?: string; onToggle: () => void }) {
  return (
    <Pressable onPress={onToggle} accessibilityRole="switch" accessibilityLabel={d ? `${t}، ${d}` : t} accessibilityState={{ checked: on }} style={s.row}>
      <View style={{ flex: 1 }}><P>{t}</P>{d ? <Mut>{d}</Mut> : null}</View>
      <View style={[s.track, on && { backgroundColor: C.primaryTeal }]}><View style={[s.knob, on && { marginStart: 20 }]} /></View>
    </Pressable>
  );
}
export function DayPick({ L, onPick }: { L: readonly number[]; onPick: (d: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {WEEK.map((d) => {
        const on = L.includes(d);
        return (
          <Pressable key={d} onPress={() => onPick(d)} accessibilityRole="checkbox" accessibilityLabel={WEEKDAYS[d]} accessibilityState={{ checked: on }} style={[s.day, on && { backgroundColor: C.primaryTeal, borderColor: C.primaryTeal }]}>
            <Txt size={11} align="center" numberOfLines={1} adjustsFontSizeToFit color={on ? C.onTealPrimary : C.textSlate}>{WEEKDAYS[d].replace(/^ال/, '')}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
export const allDays = (L: readonly number[]) => L.length === EVERY_DAY.length;

const ITEM_H = 48;
/** One of many: a field that opens a list. `i` counts from 0. */
export function Select({ label, n, v, text, onPick, hideLabel }: { label: string; n: number; v: number; text: (i: number) => string; onPick: (i: number) => void; hideLabel?: boolean }) {
  const [open, setOpen] = useState(false);
  const data = useMemo(() => Array.from({ length: n }, (_, i) => i), [n]);
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
      {hideLabel ? null : <Mut>{label}</Mut>}
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${text(v)}`} style={(x) => [s.select, pressed(x)]}>
        <Txt size={15} numberOfLines={1} style={{ flex: 1 }}>{text(v)}</Txt>
        <Ic name="chevron-down" size={17} color={C.accentBrassMuted} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label} flat>
        <FlatList
          data={data}
          style={{ maxHeight: 380 }}
          keyExtractor={String}
          getItemLayout={(_, i) => ({ length: ITEM_H, offset: ITEM_H * i, index: i })}
          initialScrollIndex={n > 7 ? Math.max(0, Math.min(v - 2, n - 7)) : undefined}
          renderItem={({ item: i }) => (
            <Pressable onPress={() => { setOpen(false); onPick(i); }} accessibilityRole="button" accessibilityLabel={text(i)} accessibilityState={{ selected: i === v }} style={[s.option, i === v && { backgroundColor: C.picked }]}>
              <Txt size={15.5} weight={i === v ? 'semibold' : 'regular'} style={{ flex: 1 }}>{text(i)}</Txt>
              {i === v ? <Ic name="check" size={17} /> : null}
            </Pressable>
          )}
        />
      </Sheet>
    </View>
  );
}
/** A day from `min` on, over the next two years. */
export const DayField = ({ label, v, min, today, onPick }: { label: string; v: number; min: number; today: number; onPick: (d: number) => void }) => (
  <Select label={label} n={730} v={Math.max(0, v - min)} onPick={(i) => onPick(min + i)} text={(i) => (min + i === today ? 'اليوم' : `${dayName(min + i)}، ${dayDate(min + i)}`)} />
);

// ── Writing ──
export function Field({ label, v, onChange, placeholder, lines = 1, max = 300, onBlur }: { label: string; v: string; onChange: (t: string) => void; placeholder?: string; lines?: number; max?: number; onBlur?: () => void }) {
  return (
    <View style={{ gap: 4 }}>
      <Mut>{label}</Mut>
      <TextInput value={v} onChangeText={onChange} onBlur={onBlur} placeholder={placeholder} placeholderTextColor={C.textFaint} maxLength={max} multiline={lines > 1} accessibilityLabel={label} style={[s.input, lines > 1 && { minHeight: 34 * lines, textAlignVertical: 'top' }]} />
    </View>
  );
}
export function Search({ v, onChange, placeholder, label }: { v: string; onChange: (t: string) => void; placeholder: string; label: string }) {
  return (
    <View style={s.search}>
      <Ic name="search" size={18} color={C.accentBrassMuted} />
      <TextInput value={v} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.textFaint} accessibilityLabel={label} returnKeyType="search" style={[s.input, { flex: 1, borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: 0 }]} />
      {v ? <IconBtn icon="x" size={18} label="مسح البحث" onPress={() => onChange('')} /> : null}
    </View>
  );
}

// ── Over the screen ──
export function Sheet({ open, onClose, title, children, foot, flat }: { open: boolean; onClose: () => void; title: string; children?: ReactNode; foot?: ReactNode; /** The content scrolls by itself. */ flat?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <SheetModal visible={open} onClose={onClose} backdropAccessibilityLabel="إغلاق">
      <KeyboardAvoidingView behavior="padding" style={{ justifyContent: 'flex-end' }}>
        <View style={[s.sheet, { maxHeight: height * 0.88, paddingBottom: 14 + bottom }]} accessibilityViewIsModal>
          <View style={s.grab} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <H3 style={{ flex: 1 }}>{title}</H3>
            <IconBtn icon="x" size={19} label="إغلاق" onPress={onClose} />
          </View>
          {flat ? children : <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 10, paddingVertical: 4 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>}
          {foot ? <View style={{ gap: 8, paddingTop: 8 }}>{foot}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </SheetModal>
  );
}

// ── Seeing ──
export function Ring({ f, size = 58, stroke = 5, color = C.primaryTeal600, track = C.surfaceTrack, children }: { f: number; size?: number; stroke?: number; color?: string; track?: string; children: ReactNode }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }, { scaleY: -1 }] }]}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeDasharray={`${len * Math.min(1, Math.max(0, f))} ${len}`} />
      </Svg>
      {children}
    </View>
  );
}
export const Bar = ({ f }: { f: number }) => (
  <View style={s.bar}><View style={{ width: `${Math.min(1, f) * 100}%`, height: 6, borderRadius: 3, backgroundColor: C.primaryTeal600 }} /></View>
);
/** «اختيارك» at the foot of a choosing screen. */
export const Chosen = ({ t, d, note, onClear }: { t: string; d?: string; note?: string; onClear?: () => void }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
    <View style={[s.dot, { backgroundColor: C.primaryTeal, width: 32, height: 32 }]}><Ic name="check" size={17} color={C.onTealPrimary} /></View>
    <View style={{ flex: 1 }}>
      <Txt weight="display" size={18} color={C.primaryTeal} numberOfLines={2} style={{ lineHeight: 30 }}>{t}</Txt>
      {d ? <Mut>{d}</Mut> : null}
      {note ? <Txt size={13} weight="medium" color="#7b4a12">{note}</Txt> : null}
    </View>
    {onClear ? <IconBtn icon="x" size={18} label="مسح الاختيار" onPress={onClear} /> : null}
  </View>
);
export const Empty = ({ t }: { t: string }) => <Card><P align="center">{t}</P></Card>;
export const More = ({ n, shown, one }: { n: number; shown: number; one: string }) => (n > shown ? <Mut>{`تظهر أول ${ar(shown)} من ${ar(n)}. ${one}`}</Mut> : null);

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingBottom: 4, minHeight: 56, backgroundColor: C.bgSand },
  ib: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 6, flexGrow: 1 },
  link: { minHeight: 44, justifyContent: 'center' },
  tag: { borderRadius: 99, backgroundColor: C.picked, paddingHorizontal: 14, paddingVertical: 5 },
  two: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  card: { backgroundColor: C.surfaceCard, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, gap: 10 },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  li: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 60, paddingVertical: 7, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: C.borderSand2 },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 54 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  hint: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: C.hint, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.borderSand },
  sw: { width: 11, height: 11, borderRadius: 3 },
  seg: { flexDirection: 'row', gap: 3, backgroundColor: C.surfaceInset, borderRadius: 14, padding: 3 },
  segBtn: { flex: 1, minHeight: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field },
  chipOn: { backgroundColor: C.primaryTeal, borderColor: C.primaryTeal },
  step: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surfaceInset, borderRadius: 14 },
  track: { width: 46, height: 27, borderRadius: 14, backgroundColor: '#b9ad92', padding: 3 },
  knob: { width: 21, height: 21, borderRadius: 11, backgroundColor: '#fff' },
  day: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  select: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, borderRadius: 13, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field, paddingHorizontal: 12 },
  option: { height: ITEM_H, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderRadius: 10 },
  input: { minHeight: 46, borderRadius: 13, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field, paddingHorizontal: 12, paddingVertical: 8, fontFamily: fonts.body, fontSize: 15.5, color: C.textInk, textAlign: 'right', writingDirection: 'rtl' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field, paddingHorizontal: 12 },
  sheet: { backgroundColor: C.bgSandRaised, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 16, paddingTop: 8 },
  grab: { alignSelf: 'center', width: 42, height: 5, borderRadius: 3, backgroundColor: C.borderSand2, marginBottom: 2 },
  foot: { paddingHorizontal: 14, paddingTop: 10, gap: 6, backgroundColor: C.bgSandRaised, borderTopWidth: 1, borderTopColor: C.borderSand },
  bar: { height: 6, borderRadius: 3, backgroundColor: C.surfaceTrack, overflow: 'hidden', alignSelf: 'stretch' },
});
