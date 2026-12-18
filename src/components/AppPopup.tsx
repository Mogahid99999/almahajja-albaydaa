/**
 * Admin popup «النوافذ المنبثقة» (0194), shown like the store update prompt:
 * on opening the app (a cold start, or a return after REOPEN_AFTER_MS). It
 * stays until the person closes it (✕) or presses one of its buttons, then that
 * popup never comes back. It waits while the tour, the «ابدأ من هنا» card, a
 * live majlis or the store update prompt is on screen, and never shows on web
 * (the admin dashboard).
 */
import Feather from '@expo/vector-icons/Feather';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  AppState,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { popupImageUrl, youtubeId, type Popup } from '@/api/popups';
import { Txt } from '@/components/ui';
import { colors, radius, shadows } from '@/constants/theme';
import { useCurrentUser } from '@/hooks/useAuth';
import { useAppPopupStore } from '@/stores/appPopupStore';
import { useLiveStore } from '@/stores/liveStore';
import { storeUpdatePromptPending, useStoreUpdateStore } from '@/stores/storeUpdateStore';
import { useTourStore } from '@/stores/tourStore';

import { REOPEN_AFTER_MS } from './StoreUpdatePrompt';

export function AppPopup() {
  const { data: user } = useCurrentUser();
  const popup = useAppPopupStore((s) => s.popup);
  const tourActive = useTourStore((s) => s.isActive);
  const startHereVisible = useTourStore((s) => s.startHereVisible);
  const inLive = useLiveStore((s) => !!s.session);
  // Subscribe so the popup re-renders when the update prompt goes away.
  useStoreUpdateStore((s) => s.dismissed);
  useStoreUpdateStore((s) => s.update);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (Platform.OS === 'web' || !userId) return;
    void useAppPopupStore.getState().check();
    let awaySince: number | null = null;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') awaySince = Date.now();
      else if (state === 'active' && awaySince != null) {
        const away = Date.now() - awaySince;
        awaySince = null;
        if (away >= REOPEN_AFTER_MS) void useAppPopupStore.getState().check();
      }
    });
    return () => sub.remove();
  }, [userId]);

  if (!popup || tourActive || startHereVisible || inLive || storeUpdatePromptPending()) return null;
  return <PopupCard popup={popup} onAnswer={(a) => void useAppPopupStore.getState().answer(a)} />;
}

export function PopupCard({ popup, onAnswer }: { popup: Popup; onAnswer: (action: number) => void }) {
  const [image, setImage] = useState<{ uri: string; ratio: number } | null>(null);

  useEffect(() => {
    let live = true;
    setImage(null);
    if (!popup.imagePath) return;
    void popupImageUrl(popup.imagePath)
      .then((uri) => {
        if (!uri || !live) return;
        Image.getSize(
          uri,
          (w, h) => live && setImage({ uri, ratio: w > 0 && h > 0 ? w / h : 16 / 9 }),
          () => live && setImage({ uri, ratio: 16 / 9 }),
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [popup.imagePath]);

  function press(i: number) {
    const b = popup.buttons[i];
    onAnswer(i + 1);
    if (!b) return;
    if (b.url.startsWith('/')) router.push(b.url as Href);
    else void Linking.openURL(b.url).catch(() => {});
  }

  const yt = popup.videoUrl ? youtubeId(popup.videoUrl) : null;

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => onAnswer(0)}>
      <View style={styles.overlay}>
        <View style={styles.scrim} />
        <View style={[styles.card, shadows.raised]}>
          <Pressable
            onPress={() => onAnswer(0)}
            accessibilityRole="button"
            accessibilityLabel="إغلاق"
            hitSlop={10}
            style={styles.close}
          >
            <Feather name="x" size={18} color={colors.textMuted} />
          </Pressable>

          <ScrollView contentContainerStyle={{ gap: 12, paddingTop: 6 }} showsVerticalScrollIndicator={false}>
            {image ? (
              <Image
                source={{ uri: image.uri }}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={{ width: '100%', aspectRatio: Math.max(0.6, image.ratio), borderRadius: radius.input, maxHeight: 280 }}
              />
            ) : null}

            <Txt weight="semibold" size={17} color={colors.textInk} align="center" style={{ paddingHorizontal: 18 }}>
              {popup.title}
            </Txt>
            {popup.body ? (
              <Txt size={13.5} color={colors.textMuted} align="center" style={{ lineHeight: 22 }}>
                {popup.body}
              </Txt>
            ) : null}

            {popup.videoUrl ? (
              <Pressable
                onPress={() => void Linking.openURL(popup.videoUrl!).catch(() => {})}
                accessibilityRole="button"
                accessibilityLabel="شاهد المقطع"
                style={({ pressed }) => [styles.video, { opacity: pressed ? 0.85 : 1 }]}
              >
                {yt ? (
                  <Image
                    source={{ uri: `https://img.youtube.com/vi/${yt}/hqdefault.jpg` }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                ) : null}
                <View style={styles.play}>
                  <Feather name="play" size={22} color={colors.onTealPrimary} />
                </View>
                <View style={styles.videoLabel}>
                  <Txt size={12} weight="medium" color="#fff">
                    شاهد المقطع
                  </Txt>
                </View>
              </Pressable>
            ) : null}
          </ScrollView>

          {popup.buttons.length ? (
            <View style={{ gap: 8, marginTop: 14 }}>
              {popup.buttons.map((b, i) => (
                <Pressable
                  key={i}
                  onPress={() => press(i)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.btn,
                    i === 0 ? styles.btnMain : styles.btnSoft,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Txt
                    weight="semibold"
                    size={14}
                    align="center"
                    color={i === 0 ? colors.onTealPrimary : colors.primaryTeal}
                  >
                    {b.label}
                  </Txt>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center' } as ViewStyle,
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15,40,36,0.18)' } as ViewStyle,
  card: {
    marginHorizontal: 22,
    maxHeight: '86%',
    backgroundColor: colors.surfaceWhite,
    borderRadius: radius.feature,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
  } as ViewStyle,
  close: {
    position: 'absolute',
    top: 10,
    left: 10,
    zIndex: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.bgSand,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  video: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.input,
    overflow: 'hidden',
    backgroundColor: '#1d2b28',
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  play: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  videoLabel: {
    position: 'absolute',
    bottom: 8,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  } as ViewStyle,
  btn: {
    minHeight: 46,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.input,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  btnMain: { backgroundColor: colors.primaryTeal, ...shadows.button } as ViewStyle,
  btnSoft: { backgroundColor: 'rgba(31,74,66,0.08)' } as ViewStyle,
});
