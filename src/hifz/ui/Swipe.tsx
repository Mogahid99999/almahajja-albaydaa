/**
 * Turning by a swipe, as in the mushaf reader (MushafPager): the next page waits
 * on the LEFT, so dragging to the right turns forward. Inside a passage only:
 * its first and last page resist.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

function Slot({ i, at, base, offset, width, children }: { i: number; at: number; base: SharedValue<number>; offset: SharedValue<number>; width: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value - (i - base.value) * width }] }));
  const away = i !== at;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { width }, style]} accessibilityElementsHidden={away} importantForAccessibility={away ? 'no-hide-descendants' : 'auto'}>
      {children}
    </Animated.View>
  );
}

export function Swipe({ at, n, width, strict, nudge, onTurn, render }: {
  at: number;
  n: number;
  width: number;
  /** The text scrolls up and down: only a clearly sideways swipe turns. */
  strict: boolean;
  /** Not swiped yet: the page moves a little once, to show that it can. */
  nudge: boolean;
  onTurn: (i: number) => void;
  render: (i: number) => ReactNode;
}) {
  const offset = useSharedValue(0);
  const base = useSharedValue(at);
  // Turned by a button: not a swipe.
  useEffect(() => {
    if (base.value !== at) {
      base.value = at;
      offset.value = 0;
    }
  }, [at, base, offset]);
  // The neighbours are needed only once a swipe starts: the page asked for comes first.
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWarm(true), 250);
    return () => clearTimeout(t);
  }, []);
  const show = nudge && n > 1;
  useEffect(() => {
    if (show) offset.value = withDelay(1100, withSequence(withTiming(34, { duration: 320 }), withTiming(0, { duration: 380 })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the passage opens
  }, []);

  const pan = Gesture.Pan()
    .withTestId('turn')
    .enabled(n > 1)
    .activeOffsetX(strict ? [-24, 24] : [-14, 14])
    .failOffsetY(strict ? [-12, 12] : [-20, 20])
    .onUpdate((e) => {
      const p = base.value;
      const edge = (e.translationX > 0 && p >= n - 1) || (e.translationX < 0 && p <= 0);
      offset.value = edge ? e.translationX * 0.25 : e.translationX;
    })
    .onEnd((e) => {
      const dx = e.translationX;
      const fast = Math.abs(e.velocityX) > 450 && Math.abs(dx) > 30;
      const dir = dx > width * 0.2 || (fast && dx > 0) ? 1 : dx < -width * 0.2 || (fast && dx < 0) ? -1 : 0;
      const target = base.value + dir;
      if (!dir || target < 0 || target >= n) {
        offset.value = withTiming(0, { duration: 180 });
        return;
      }
      offset.value = withTiming(dir * width, { duration: 240 }, (done) => {
        if (!done) return;
        base.value = target;
        offset.value = 0;
        runOnJS(onTurn)(target);
      });
    });

  return (
    <GestureDetector gesture={pan}>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        {(warm ? [at - 1, at, at + 1] : [at]).filter((i) => i >= 0 && i < n).map((i) => (
          <Slot key={i} i={i} at={at} base={base} offset={offset} width={width}>{render(i)}</Slot>
        ))}
      </View>
    </GestureDetector>
  );
}
