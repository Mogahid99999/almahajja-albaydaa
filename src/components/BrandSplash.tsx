import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Polygon, Rect } from 'react-native-svg';

import { Txt } from '@/components/ui/Txt';
import { colors } from '@/constants/theme';

/** After this long a quiet line says the app is still coming, so a slow start is not taken for a freeze. */
const SLOW_MS = 7000;
/** How long the opening takes, from the empty tile to the name: the app waits this long before it goes on. */
export const SPLASH_INTRO_MS = 1500;

const TILE = '#1e3d2f';
const BRASS = '#c9a050';
const SIZE = 116;

// The mark as it is drawn in the source artwork (assets/logo.pdf), on a square of 100: sharp at any size.
const ROAD = '27.33,87.92 72.65,87.92 55.86,45.42 44.14,45.42';
const PAGE_RIGHT = '40.22,33.21 49.61,37.60 49.61,42.01 40.22,37.60';
const PAGE_LEFT = '59.76,33.21 50.39,37.60 50.39,42.01 59.76,37.60';

const layer = { position: 'absolute' as const, top: 0, left: 0, width: SIZE, height: SIZE };
const Layer = ({ children }: { children: React.ReactNode }) => (
  <Svg width={SIZE} height={SIZE} viewBox="0 0 100 100">
    {children}
  </Svg>
);

/**
 * The opening screen, over the same sand background the phone shows before the app is up (that
 * one is left empty: no still picture comes before this). The mark is drawn, not shown: the tile
 * comes in, the white way rises from its foot, the book opens above it, and the name follows.
 * While the app is still coming the drawing goes on again and again, in place of a spinner.
 *
 * `named`: the fonts are loaded, so the name can be drawn in its own face.
 * `still`: the tile and the name are there at once (a second wait, right after the first); the drawing still goes on.
 * `note`: what the app is doing, in place of the quiet line.
 */
export function BrandSplash({ named = true, still = false, note }: { named?: boolean; still?: boolean; note?: string }) {
  const at = (v: number) => new Animated.Value(still ? 1 : v);
  const tile = useRef(at(0)).current;
  const road = useRef(at(0)).current;
  const book = useRef(at(0)).current;
  const name = useRef(at(0)).current;
  const line = useRef(at(0)).current;
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const out = Easing.out(Easing.cubic);
    // The mark is drawn, stays a moment, is taken back and drawn again, for as long as the app is coming:
    // a slow connection shows the same motion going on, never a picture that stopped.
    const draw = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(road, { toValue: 1, duration: 620, easing: out, useNativeDriver: true }),
          Animated.spring(book, { toValue: 1, friction: 5, tension: 60, delay: 460, useNativeDriver: true }),
        ]),
        Animated.delay(1100),
        Animated.parallel([
          Animated.timing(book, { toValue: 0, duration: 260, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
          Animated.timing(road, { toValue: 0, duration: 420, delay: 120, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        ]),
        Animated.delay(160),
      ]),
    );
    road.setValue(0);
    book.setValue(0);
    const enter = Animated.spring(tile, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true });
    if (!still) enter.start();
    const t = setTimeout(() => draw.start(), still ? 0 : 180);
    return () => {
      clearTimeout(t);
      enter.stop();
      draw.stop();
    };
  }, [still, tile, road, book]);

  // The name waits for its face; by then the mark is usually drawn already.
  useEffect(() => {
    if (!named || still) return;
    const words = Animated.parallel([
      Animated.timing(name, { toValue: 1, duration: 420, delay: 760, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(line, { toValue: 1, duration: 420, delay: 960, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    words.start();
    return () => words.stop();
  }, [named, still, name, line]);

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, []);

  const rise = (v: Animated.Value) => ({ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] });
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSand }} accessibilityLabel="المحجة البيضاء" accessibilityRole="image">
      <Animated.View style={{ width: SIZE, height: SIZE, opacity: tile.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ scale: tile.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }}>
        <View style={layer}>
          <Layer>
            <Rect x={0} y={0} width={100} height={100} rx={21.9} fill={TILE} />
          </Layer>
        </View>
        {/* The way rises: a window that climbs from under the tile, over a picture that stays where it is. */}
        <Animated.View style={[layer, { overflow: 'hidden', transform: [{ translateY: road.interpolate({ inputRange: [0, 1], outputRange: [SIZE * 0.56, 0] }) }] }]}>
          <Animated.View style={[layer, { transform: [{ translateY: road.interpolate({ inputRange: [0, 1], outputRange: [-SIZE * 0.56, 0] }) }] }]}>
            <Layer>
              <Polygon points={ROAD} fill="#ffffff" />
            </Layer>
          </Animated.View>
        </Animated.View>
        {/* The book opens from its spine, which is the middle of the tile, and settles a little lower. */}
        <Animated.View
          style={[
            layer,
            {
              opacity: book.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
              transform: [{ translateY: book.interpolate({ inputRange: [0, 1], outputRange: [-SIZE * 0.07, 0] }) }, { scaleX: book.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }) }],
            },
          ]}
        >
          <Layer>
            <Polygon points={PAGE_RIGHT} fill={BRASS} />
            <Polygon points={PAGE_LEFT} fill={BRASS} />
          </Layer>
        </Animated.View>
      </Animated.View>

      {/* Below the centre, so the mark stays where the phone's own opening picture had it. */}
      <View style={{ position: 'absolute', top: '50%', marginTop: SIZE / 2 + 22, alignItems: 'center' }}>
        {named ? (
          <>
            <Animated.View style={rise(name)}>
              <Txt weight="display" size={30} color={colors.primaryTeal}>
                المَحجّة البَيْضَاء
              </Txt>
            </Animated.View>
            <Animated.View style={[{ marginTop: 4 }, rise(line)]}>
              <Txt size={13.5} color={colors.textGhost}>
                مجالس الدروس الشرعية
              </Txt>
            </Animated.View>
            {note || slow ? (
              <Txt size={12.5} color={colors.textGhost} style={{ marginTop: 26 }}>
                {note ?? 'لحظات…'}
              </Txt>
            ) : null}
          </>
        ) : null}
      </View>
    </View>
  );
}
