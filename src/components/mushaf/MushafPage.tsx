/**
 * One mushaf page, in one of three modes:
 *   print  — Madinah print: each word drawn by that page's own font (downloaded pack)
 *   simple — the same 15 lines in the bundled KFGQPC Hafs V22 font («الخط المبسّط»)
 *   flex   — enlarged reading: the page's V22 text reflows and scrolls vertically
 *
 * Fixed modes lay the page out ONCE at a logical 340×588 and scale the whole
 * page to the screen, so lines never reflow. Every line is justified by word
 * spacing only; the few lines wider than the page get one uniform shrink
 * (precomputed at build time). Text and diacritics are never changed.
 */
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { colors, fonts } from '@/constants/theme';
import { wordsOfPieces } from '@/hifz/linePieces';
import { isHiddenLook, lookOf, type WordLook, type WordMask, type WordRef } from '@/hifz/wordMask';
import type { GlyphIndex } from '@/mushaf/pack';
import { ensurePageFont, isPageFontLoaded, qcfFamily, type FontSet } from '@/mushaf/qcfFonts';
import {
  ar,
  ayahNumber,
  BASMALA,
  FIXED,
  isOpeningPage,
  pageInfo,
  pageLines,
  suraName,
  tokenWords,
  type Line,
  type Token,
} from '@/mushaf/quran';
import { FONT_LEVELS } from '@/mushaf/store';
import { TASMEE_COLOR, TASMEE_SOFT } from '@/tasmee/colors';

import { MushafSheet, sheetGeometry, TEXT_H, TEXT_W } from './MushafFrame';

export type MushafMode = 'print' | 'simple' | 'flex';
export const HAFS_FAMILY = 'UthmanicHafsV22';

const PAPER = '#f8f1e1';
export const INK = '#231f1b';
export const MARK = '#8a6a35';
const PAGE_W = FIXED.width; // 340
const PAGE_H = 588;
// The frame is drawn around exactly this box; a mismatch would shift lines.
if (PAGE_W !== TEXT_W || PAGE_H !== TEXT_H) throw new Error('mushaf text box and frame disagree');
const LINE_H = PAGE_H / 15;
export const FLEX_BASE = 20.5;
/** Hafs line box ≈ (2371 + 1217) / 2048 = 1.75 em; + 0.3 em = the old 2.05 em pitch. */
export const FLEX_ROW_GAP_EM = 0.3;

/**
 * Ink room (2026-11-21, a student's report: word starts, their first diacritics,
 * the second dot of an initial ي cut off). Android's TextView clips its text to its
 * content box horizontally (padding moves the clip with it) and to its outer box
 * vertically. Measured over the whole mushaf (all 604 pages / all 21 133 words):
 *   Madinah page fonts — real ink reaches 0.51 em past a word's advance on its
 *     start side, 0.23 em on its end side; beyond that the fonts only carry a few
 *     stray specks (< 0.002 em², up to 2.3 em away) that were never meant to show;
 *   Hafs (simplified) — marks reach 0.93 em (start) / 0.73 em (end), and stacked
 *     marks 0.06 em above / 0.03 em below the font's own box.
 * So a word carries no-break spaces of the bundled Hafs font on each side (450/2048
 * em each, no line-break point): 3 for the Madinah fonts (0.66 em — every letter and
 * mark with ≥ 0.15 em to spare, the far specks still hidden), 5 for Hafs (1.1 em);
 * plus 0.15 em of vertical padding. Equal negative margins put the word exactly
 * where it was: lines and justification don't move.
 */
export const NBSP_EM = 450 / 2048;
const V_ROOM_EM = 0.15;
const NBSP = String.fromCharCode(0xa0);

export function Word({
  size,
  family,
  color,
  room,
  children,
  boxed,
}: {
  size: number;
  family: string;
  color: string;
  /** No-break spaces on each side. */
  room: number;
  children: string;
  /**
   * Inside a WordBox, which takes the side margins. 'size' is the unseen copy that
   * gives the box its width; 'over' is the word itself, drawn with width to spare.
   */
  boxed?: 'size' | 'over';
}) {
  const pad = NBSP.repeat(room);
  return (
    <Text
      allowFontScaling={false}
      {...(boxed === 'size' ? { numberOfLines: 1 } : null)}
      style={{
        fontFamily: HAFS_FAMILY,
        fontSize: size,
        color,
        marginHorizontal: boxed ? 0 : -size * NBSP_EM * room,
        paddingVertical: size * V_ROOM_EM,
        marginVertical: -size * V_ROOM_EM,
        ...(boxed === 'size' ? styles.sizer : boxed === 'over' ? { ...styles.over, left: -size, right: -size } : null),
      }}
    >
      {pad}
      <Text style={{ fontFamily: family }}>{children}</Text>
      {pad}
    </Text>
  );
}
/** A memorization session on this page: what each word looks like, and what a tap on it does. */
export type AyahMark = { note?: boolean; stumble?: boolean };
export type SessionWords = {
  mask: WordMask;
  onWord?: (words: readonly WordRef[]) => void;
  /** A tap on an ayah's number. */
  onAyah?: (g: number) => void;
  /** Ayat the student wrote on or stumbled in. */
  marks?: ReadonlyMap<number, AyahMark>;
};

type WordProps = { size: number; family: string; color: string; room: number; children: string };

/**
 * A word that can be pressed or marked. Android lays a word out again in a box a
 * hair narrower than the one it measured, and short words («قَدۡ», «فِي», «ثُمَّ») then
 * break in two lines. So an unseen copy gives the box its size, and the word is
 * drawn over it with one em to spare on both sides («فِي» asks for over 12dp more).
 * The press and the colour lie under the word and cover its letters only, not its ink room.
 */
export function WordBox({ style, textStyle, label, role, selected, hitSlop, onPress, over, ...word }: WordProps & {
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<ViewStyle>;
  label?: string;
  role?: 'button';
  selected?: boolean;
  hitSlop?: number;
  onPress?: () => void;
  over?: ReactNode;
}) {
  const room = word.size * NBSP_EM * word.room;
  const under: ViewStyle = { position: 'absolute', top: 0, bottom: 0, left: room, right: room };
  return (
    <View style={{ marginHorizontal: -room }} pointerEvents="box-none">
      {onPress ? (
        <Pressable onPress={onPress} hitSlop={hitSlop} accessibilityRole={role} accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} style={[under, style]}>
          {over}
        </Pressable>
      ) : <View style={[under, style]}>{over}</View>}
      <View pointerEvents="none" style={textStyle} importantForAccessibility={onPress ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!onPress}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Word {...word} boxed="size" />
        </View>
        <Word {...word} boxed="over" />
      </View>
    </View>
  );
}

/** What a screen reader says after a word about its look. */
const LOOK_SAID: Partial<Record<WordLook, string>> = {
  red: 'خطأ في الحفظ',
  orange: 'يُرجَّح خطأ في النطق',
  blue: 'يُرجَّح خطأ في المد',
  faint: 'لم تُقرأ',
  peeked: 'كشفتها',
};

/** The band of the word expected, just after a slip: it shakes once. */
function Shaken() {
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const to = (v: number) => Animated.timing(x, { toValue: v, duration: 55, useNativeDriver: true });
    const run = Animated.sequence([to(5), to(-5), to(4), to(-4), to(2), to(0)]);
    run.start();
    return () => run.stop();
  }, [x]);
  return <Animated.View style={[styles.hiddenBar, styles.nextBar, styles.slipBar, { transform: [{ translateX: x }] }]} />;
}

/**
 * A word that can be hidden. The wrapper is exactly the word's own width, so the
 * line keeps its justification, and the hidden word still holds its place.
 */
const SessionWord = memo(function SessionWord({
  session,
  words,
  ...word
}: WordProps & { session: SessionWords; words: readonly WordRef[] }) {
  const { mask, onWord } = session;
  const id = words.map((w) => w.join('.')).join(' ');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `id` is the value of `words`
  const subscribe = useCallback((fn: () => void) => mask.subscribe(words, fn), [mask, id]);
  const look = useSyncExternalStore(subscribe, () => lookOf(mask, words));
  const hidden = isHiddenLook(look);
  const kind = look === 'red' || look === 'orange' || look === 'blue' ? look : null;
  // The pieces of the printed page are not letters: nothing to read out but what is said about them.
  const read = word.family === HAFS_FAMILY ? word.children : '';
  const about = LOOK_SAID[look];
  return (
    <WordBox
      {...word}
      // The coloured page fonts keep their own colours; the ground under the word carries the note there.
      color={kind ? TASMEE_COLOR[kind] : word.color}
      onPress={onWord ? () => onWord(words) : undefined}
      label={hidden ? 'كلمة مخفية' : about ? [read, about].filter(Boolean).join('، ') : read || undefined}
      style={look === 'stumble' ? styles.stumble : look === 'said' ? styles.said : kind && { backgroundColor: TASMEE_SOFT[kind], borderRadius: 6 }}
      // Not a transparent text colour: Android draws that as black.
      textStyle={hidden ? styles.hiddenWord : look === 'outside' ? styles.outside : look === 'faint' ? styles.faint : look === 'peeked' && styles.peeked}
      over={look === 'shake' ? <Shaken /> : hidden ? <View style={[styles.hiddenBar, look === 'next' && styles.nextBar]} /> : null}
    />
  );
}, (a, b) => a.session === b.session && a.children === b.children && a.size === b.size && a.family === b.family &&
  a.color === b.color && a.words.length === b.words.length && a.words.every((w, i) => w[0] === b.words[i][0] && w[1] === b.words[i][1]));

/** An ayah's number during a session: it opens what can be done with that ayah. */
export function AyahNumber({ session, g, ...word }: WordProps & { session: SessionWords; g: number }) {
  const { onAyah, marks } = session;
  const m = marks?.get(g);
  const said = [`الآية ${ar(ayahNumber(g))}`, m?.stumble && 'موضع تعثر', m?.note && 'عليها ملاحظة'].filter(Boolean).join('، ');
  return (
    <WordBox
      {...word}
      color={m?.stumble ? '#8c2f20' : word.color}
      onPress={onAyah ? () => onAyah(g) : undefined}
      role={onAyah ? 'button' : undefined}
      label={said}
      hitSlop={10}
      style={m && (m.note ? styles.noted : styles.stumble)}
    />
  );
}

/** What a line holds, in reading order: its words, and null for each ayah number. */
function lineWords(tokens: readonly Token[]): (WordRef | null)[] {
  return tokens.flatMap((t): (WordRef | null)[] =>
    t.k === 'n' ? [null] : Array.from({ length: t.to - t.from + 1 }, (_, i) => [t.g, t.from + i] as const),
  );
}

const ROOM_PRINT = 3;
/** The coloured fonts' marks reach 1.05 em past a word; the few that reach farther are listed in the pack (build-tajweed-pack.mjs). */
const ROOM_TAJWEED = 5;
export const ROOM_HAFS = 5;

function numberWord(key: string, size: number, g: number, session: SessionWords | undefined) {
  const look = { size, family: HAFS_FAMILY, color: MARK, room: ROOM_HAFS, children: ar(ayahNumber(g)) };
  return session ? <AyahNumber key={key} session={session} g={g} {...look} /> : <Word key={key} {...look} />;
}
export function hafsWord(key: string, size: number, w: string, session: SessionWords | undefined, ref: WordRef) {
  const look = { size, family: HAFS_FAMILY, color: INK, room: ROOM_HAFS, children: w };
  return session ? <SessionWord key={key} session={session} words={[ref]} {...look} /> : <Word key={key} {...look} />;
}

function SuraHeader({ sura, flex }: { sura: number; flex?: boolean }) {
  return (
    <View style={[styles.hdOuter, flex && { width: '100%', marginVertical: 10 }]}>
      <View style={styles.hdInner}>
        {/* One string, stretched + centered, simple breaking: a content-sized centered
            Arabic Text on Android drops its last word (page 262 showed «سُورَةُ» without
            «الحجر», 2026-11-21). */}
        <Text style={styles.hdText} allowFontScaling={false} textBreakStrategy="simple" numberOfLines={1}>
          {`سُورَةُ ${suraName(sura)}`}
        </Text>
      </View>
    </View>
  );
}

/**
 * Whether THIS page's font is registered — read from the font registry on every
 * render, never remembered: the pager reuses its three slots across turns, so a
 * flag kept in state would still say «ready» for the previous page and draw the
 * new page's glyph codes before its font exists (blank words that never redraw).
 * The state only triggers the redraw once the font has loaded.
 */
function usePageFont(packUri: string | null, page: number, lines: readonly string[] | null, set: FontSet) {
  const [, setLoadedTick] = useState(0);
  // A coloured page may borrow a few words from its neighbour's font: it waits for both.
  const need = lines ? [page, ...new Set(lines.flatMap((l) => [...l.matchAll(/(\d+):/g)].map((m) => +m[1])))] : [];
  const key = need.join(' ');
  useEffect(() => {
    if (!packUri || !key) return;
    const missing = key.split(' ').map(Number).filter((p) => !isPageFontLoaded(p, set));
    if (!missing.length) return;
    let alive = true;
    Promise.all(missing.map((p) => ensurePageFont(packUri, p, set))).then(
      () => alive && setLoadedTick((n) => n + 1),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [packUri, key, set]);
  return need.every((p) => isPageFontLoaded(p, set));
}

function FixedPage({
  page,
  mode,
  text,
  glyphs,
  packUri,
  fontSet = 'madinah',
  width,
  height,
  session,
}: {
  page: number;
  fontSet?: FontSet;
  session?: SessionWords;
  mode: 'print' | 'simple';
  text: readonly string[];
  glyphs: GlyphIndex | null;
  packUri: string | null;
  width: number;
  height: number;
}) {
  const print = mode === 'print' && !!glyphs;
  const fontReady = usePageFont(packUri, page, print ? glyphs!.pages[page - 1] : null, fontSet);
  const lines = pageLines(page);
  const opening = isOpeningPage(page);
  const geo = sheetGeometry(width, height);
  const info = pageInfo(page);
  const shown = opening ? lines.filter((l) => l.t !== 'e') : lines;

  const renderText = (l: Extract<Line, { t: 'x' }>, li: number) => {
    if (print) {
      if (!fontReady) return null;
      const g = glyphs!;
      const words = g.pages[page - 1][li].split(' ');
      const size = g.fx.font * (g.shrink[`${page}.${li + 1}`] ?? 1);
      const refs = session ? lineWords(l.tokens) : null;
      const pieces = refs ? wordsOfPieces(page, li + 1, refs, words.length) : null;
      // The line's ayah numbers, in order: the pieces that stand for no word.
      const numbers = refs ? l.tokens.flatMap((t) => (t.k === 'n' ? [t.g] : [])) : [];
      let n = 0;
      return words.map((w, i) => {
        const mine = pieces?.[i];
        const [from, code] = w.includes(':') ? w.split(':') : [page, w];
        const room = fontSet === 'tajweed' ? (g.room?.[`${page}.${li + 1}.${i}`] ?? ROOM_TAJWEED) : ROOM_PRINT;
        const look = { size, family: qcfFamily(+from, fontSet), color: INK, room, children: code };
        if (pieces && mine === null && numbers[n] !== undefined)
          return <AyahNumber key={i} session={session!} g={numbers[n++]} {...look} />;
        return mine ? <SessionWord key={i} session={session!} words={mine} {...look} /> : <Word key={i} {...look} />;
      });
    }
    const size = FIXED.font * l.shrink;
    const out: ReactNode[] = [];
    l.tokens.forEach((t, ti) => {
      if (t.k === 'n') {
        out.push(numberWord(`${ti}`, size, t.g, session));
      } else {
        tokenWords(text, t).forEach((w, wi) =>
          out.push(hafsWord(`${ti}.${wi}`, size, w, session, [t.g, t.from + wi])),
        );
      }
    });
    return out;
  };

  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <MushafSheet geo={geo} page={page} suraTitle={`سُورَةُ ${info.suraName}`} juz={info.juz}>
      <View
        style={{
          width: PAGE_W,
          height: PAGE_H,
          justifyContent: opening ? 'center' : 'space-between',
          gap: opening ? 2 : 0,
        }}
      >
        {shown.map((l, i) => {
          const li = opening ? lines.indexOf(l) : i;
          if (l.t === 'h')
            return (
              <View key={i} style={[styles.fxRow, { justifyContent: 'center' }]}>
                <SuraHeader sura={l.sura} />
              </View>
            );
          if (l.t === 'b')
            return (
              <View key={i} style={[styles.fxRow, { justifyContent: 'center' }]}>
                <Word size={20} family={HAFS_FAMILY} color={INK} room={ROOM_HAFS}>
                  {BASMALA}
                </Word>
              </View>
            );
          if (l.t === 'e') return <View key={i} style={styles.fxRow} />;
          return (
            <View
              key={i}
              style={[
                styles.fxRow,
                opening
                  ? { justifyContent: 'center', gap: 5, width: 260, alignSelf: 'center' }
                  : { justifyContent: 'space-between' },
              ]}
            >
              {renderText(l, li)}
            </View>
          );
        })}
      </View>
      </MushafSheet>
    </View>
  );
}

function FlexPage({ page, text, level, bottomPad, session }: { page: number; text: readonly string[]; level: number; bottomPad: number; session?: SessionWords }) {
  const size = FLEX_BASE * FONT_LEVELS[level];
  const blocks: ReactNode[] = [];
  let para: ReactNode[] = [];
  // One item per word (not one paragraph Text): a paragraph clips the ink of the
  // words at its own edges — the tail of every line's last word. Lines are justified
  // per line (space-between, at least a space apart); the paragraph's last line is
  // packed to its start by the growing spacer. Line pitch stays 2.05 em.
  const flush = (key: string) => {
    if (!para.length) return;
    blocks.push(
      <View key={key} style={[styles.flexPara, { columnGap: size * NBSP_EM * 1.2, rowGap: size * FLEX_ROW_GAP_EM }]}>
        {para}
        <View style={{ flexGrow: 1 }} />
      </View>,
    );
    para = [];
  };
  pageLines(page).forEach((l, i) => {
    if (l.t === 'h') {
      flush(`p${i}`);
      blocks.push(<SuraHeader key={`h${i}`} sura={l.sura} flex />);
    } else if (l.t === 'b') {
      flush(`p${i}`);
      blocks.push(
        <Text key={`b${i}`} allowFontScaling={false} style={[styles.flexBasm, { fontSize: size, lineHeight: size * 2 }]}>
          {BASMALA}
        </Text>,
      );
    } else if (l.t === 'x') {
      l.tokens.forEach((t, ti) => {
        if (t.k === 'n') {
          para.push(numberWord(`${i}.${ti}`, size, t.g, session));
        } else {
          tokenWords(text, t).forEach((w, wi) =>
            para.push(hafsWord(`${i}.${ti}.${wi}`, size, w, session, [t.g, t.from + wi])),
          );
        }
      });
    }
  });
  flush('end');
  return (
    <ScrollView
      style={{ flex: 1 }}
      // Wide enough for the farthest Hafs mark at the line edges (0.93 em) at every size.
      contentContainerStyle={{ paddingTop: session ? 12 : 56, paddingHorizontal: Math.max(18, size * 0.95), paddingBottom: bottomPad }}
      showsVerticalScrollIndicator={false}
      overScrollMode="never"
    >
      {blocks}
    </ScrollView>
  );
}

export const MushafPage = memo(function MushafPage(props: {
  page: number;
  mode: MushafMode;
  level: number;
  text: readonly string[];
  glyphs: GlyphIndex | null;
  packUri: string | null;
  /** Whose page fonts `glyphs` and `packUri` are. */
  fontSet?: FontSet;
  width: number;
  height: number;
  /** Only a memorization session passes this. Keep the object stable between renders. */
  session?: SessionWords;
}) {
  return (
    <View style={{ width: props.width, height: props.height, backgroundColor: PAPER }}>
      {props.mode === 'flex' ? (
        <FlexPage page={props.page} text={props.text} level={props.level} bottomPad={props.session ? 16 : 72} session={props.session} />
      ) : (
        <FixedPage
          page={props.page}
          mode={props.mode}
          text={props.text}
          glyphs={props.glyphs}
          packUri={props.packUri}
          fontSet={props.fontSet}
          width={props.width}
          height={props.height}
          session={props.session}
        />
      )}
    </View>
  );
});

export const MUSHAF_PAPER = PAPER;

const styles = StyleSheet.create({
  sizer: { opacity: 0 },
  over: { position: 'absolute', top: 0, textAlign: 'center' },
  hiddenWord: { opacity: 0 },
  hiddenBar: { position: 'absolute', left: '3%', right: '3%', top: '62%', height: 3, borderRadius: 2, backgroundColor: '#d8c9a6' },
  nextBar: { backgroundColor: TASMEE_COLOR.next, height: 4 },
  slipBar: { backgroundColor: TASMEE_COLOR.red },
  faint: { opacity: 0.35 },
  peeked: { opacity: 0.6 },
  stumble: { backgroundColor: '#f3cfc4', borderRadius: 6 },
  said: { backgroundColor: '#d3e6dc', borderRadius: 6 },
  outside: { opacity: 0.2 },
  noted: { backgroundColor: '#f1dfae', borderRadius: 6 },
  fxRow: { height: LINE_H, flexDirection: 'row', alignItems: 'center' },
  hdOuter: {
    width: '92%',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: colors.accentBrassSoft,
    borderRadius: 10,
    padding: 3,
    backgroundColor: colors.bgSandRaised,
  },
  hdInner: { borderWidth: 1, borderColor: colors.borderSand2, borderRadius: 7, paddingVertical: 1, alignItems: 'center' },
  hdText: {
    fontFamily: fonts.display,
    fontSize: 15,
    color: colors.primaryTeal,
    lineHeight: 26,
    alignSelf: 'stretch',
    textAlign: 'center',
  },
  flexPara: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  flexBasm: { fontFamily: HAFS_FAMILY, color: INK, textAlign: 'center', marginBottom: 6 },
});
