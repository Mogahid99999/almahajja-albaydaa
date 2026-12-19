/**
 * A video that plays in place: a poster until pressed, then the player right
 * there, and «ملء الشاشة» for the whole phone (a vertical video fills it). The
 * position carries into full screen and back. Where the in-app player isn't
 * available (an older build, web, or a link it can't play) the poster opens
 * the link outside instead.
 */
import Feather from '@expo/vector-icons/Feather';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Image, Linking, Modal, Pressable, StatusBar, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt } from '@/components/ui/Txt';
import { colors } from '@/constants/theme';

import { canEmbedVideo, VideoEmbed, videoSource, type VideoEmbedHandle, type VideoSource } from './VideoEmbed';

function FullVideo({ source, start, onTime, onClose }: { source: VideoSource; start: number; onTime: (t: number) => void; onClose: () => void }) {
  const ins = useSafeAreaInsets();
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={onClose} supportedOrientations={['portrait']}>
      <StatusBar hidden />
      <View style={{ flex: 1, backgroundColor: '#000', paddingTop: ins.top, paddingBottom: ins.bottom }}>
        <VideoEmbed source={source} start={start} onTime={onTime} style={{ flex: 1 }} />
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="إغلاق ملء الشاشة"
          hitSlop={12}
          style={({ pressed }) => [{ position: 'absolute', top: ins.top + 10, right: 14, width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}
        >
          <Feather name="x" size={22} color="#fff" />
        </Pressable>
      </View>
    </Modal>
  );
}

/** The «ملء الشاشة» pill; callers place it (beside a title, under the video…). */
export function FullScreenButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="ملء الشاشة"
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 38, borderRadius: 19, backgroundColor: colors.surfaceInset }, pressed && { opacity: 0.75 }]}
    >
      <Feather name="maximize-2" size={16} color={colors.primaryTeal} />
      <Txt weight="semibold" size={13.5} color={colors.primaryTeal}>ملء الشاشة</Txt>
    </Pressable>
  );
}

type Props = {
  url: string;
  /** Plays tall (9:16) once started; YouTube Shorts links are always vertical. */
  vertical?: boolean;
  /** Most of the screen a tall video may take inline. */
  maxHeightRatio?: number;
  posterStyle?: StyleProp<ViewStyle>;
  label?: string;
  /** Also write `label` on the poster (bottom corner). */
  showLabel?: boolean;
  /** Rendered under the video: gets `expand` while it plays (null before) and whether it failed. */
  children?: (s: { expand: (() => void) | null; failed: boolean }) => ReactNode;
};

export function InlineVideo({ url, vertical, maxHeightRatio = 0.62, posterStyle, label = 'شاهد المقطع', showLabel, children }: Props) {
  const [mode, setMode] = useState<'poster' | 'inline' | 'full'>('poster');
  const [failed, setFailed] = useState(false);
  const [w, setW] = useState(0);
  const t = useRef(0);
  const inline = useRef<VideoEmbedHandle>(null);
  const { height: winH } = useWindowDimensions();
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') inline.current?.pause(); });
    return () => sub.remove();
  }, []);

  const source = videoSource(url);
  const embed = !!source && !failed && canEmbedVideo();
  const tallVideo = vertical ?? (source?.kind === 'youtube' && source.vertical);
  const playing = embed && mode !== 'poster';
  const tall = w ? Math.min((w * 16) / 9, winH * maxHeightRatio) : 0;
  const thumb = source?.kind === 'youtube' ? `https://img.youtube.com/vi/${source.id}/hqdefault.jpg` : null;
  const onTime = (x: number) => { t.current = x; };
  const openOutside = () => void Linking.openURL(url).catch(() => {});

  return (
    <View style={{ gap: 0 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {source && playing && mode === 'inline' ? (
          <View style={[{ backgroundColor: '#000' }, tallVideo ? (tall ? { height: tall } : { aspectRatio: 9 / 16 }) : { aspectRatio: 16 / 9 }]}>
            <VideoEmbed ref={inline} source={source} start={t.current} onTime={onTime} onError={() => { setFailed(true); setMode('poster'); }} style={{ flex: 1 }} />
          </View>
        ) : (
          <Pressable
            onPress={() => (mode === 'full' ? undefined : embed ? setMode('inline') : openOutside())}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [{ aspectRatio: 16 / 9, backgroundColor: colors.primaryTeal, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, posterStyle, pressed && { opacity: 0.85 }]}
          >
            {thumb ? <Image source={{ uri: thumb }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" /> : null}
            <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(22,53,47,0.85)', alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="play" size={24} color={colors.onTealPrimary} />
            </View>
            {showLabel ? (
              <View style={{ position: 'absolute', bottom: 8, right: 10, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
                <Txt size={12} weight="medium" color="#fff">{label}</Txt>
              </View>
            ) : null}
          </Pressable>
        )}
      </View>
      {children?.({ expand: playing ? () => { inline.current?.pause(); setMode('full'); } : null, failed })}
      {source && embed && mode === 'full' ? <FullVideo source={source} start={t.current} onTime={onTime} onClose={() => setMode('inline')} /> : null}
    </View>
  );
}
