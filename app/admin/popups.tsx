/**
 * «النوافذ المنبثقة» — /admin/popups (0194, admin only). The admin writes a
 * window like the update prompt: a title, text, an optional image, an optional
 * video link and up to three buttons. Each person sees it once on opening the
 * app, until they close it or press a button. The list shows how many answered,
 * closed, and pressed each button.
 */
import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { videoSource } from '@/components/media/VideoEmbed';
import {
  buttonUrlOk,
  type AdminPopup,
  type PopupAudience,
  type PopupButton,
  type PopupPlatform,
} from '@/api/popups';
import { AdminShell } from '@/components/admin/AdminShell';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Pills } from '@/components/admin/quran/kit';
import { Card, Toggle, Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { colors, fonts, radius } from '@/constants/theme';
import { useAdminPopups, useDeletePopup, usePopupImageUrl, useSavePopup, useUploadPopupImage } from '@/hooks/usePopups';
import { getDocumentAsync } from '@/lib/documentPicker';
import { staffErrorText } from '@/lib/errorText';
import { arNum } from '@/lib/format';

/** In-app destinations for a button (same routes as the reminders' chips). */
const IN_APP: { label: string; url: string }[] = [
  { label: 'الرئيسية', url: '/' },
  { label: 'إنشاء حساب', url: '/(auth)/register' },
  { label: 'رحلتي العلمية', url: '/(student)/journey' },
  { label: 'ساحة الأسئلة', url: '/(student)/questions' },
  { label: 'رفيق الدراسة', url: '/(student)/buddy-search' },
  { label: 'التنبيهات', url: '/(student)/notifications' },
  { label: 'عن المنصة', url: '/(student)/about' },
];

const AUDIENCE = [['all', 'الجميع'], ['registered', 'المسجّلون'], ['guests', 'الضيوف']] as const;
const PLATFORM = [['all', 'كل الأجهزة'], ['android', 'أندرويد'], ['ios', 'آيفون']] as const;
const DURATION = [['0', 'حتى أوقفها'], ['3', '3 أيام'], ['7', 'أسبوع'], ['30', 'شهر']] as const;
type Duration = (typeof DURATION)[number][0];

type Draft = {
  id?: string;
  title: string;
  body: string;
  imagePath: string | null;
  videoUrl: string;
  buttons: PopupButton[];
  audience: PopupAudience;
  platform: PopupPlatform;
  duration: Duration;
  endsAt: string | null;
  active: boolean;
};

const EMPTY: Draft = {
  title: '',
  body: '',
  imagePath: null,
  videoUrl: '',
  buttons: [],
  audience: 'all',
  platform: 'all',
  duration: '0',
  endsAt: null,
  active: true,
};

function dateText(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('ar', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function AdminPopupsScreen() {
  const list = useAdminPopups();
  const save = useSavePopup();
  const del = useDeletePopup();
  const upload = useUploadPopupImage();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [toDelete, setToDelete] = useState<AdminPopup | null>(null);
  const preview = usePopupImageUrl(draft.imagePath);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  function edit(p: AdminPopup) {
    setDraft({
      id: p.id,
      title: p.title,
      body: p.body ?? '',
      imagePath: p.imagePath,
      videoUrl: p.videoUrl ?? '',
      buttons: p.buttons.map((b) => ({ ...b })),
      audience: p.audience,
      platform: p.platform,
      duration: '0',
      endsAt: p.endsAt,
      active: p.active,
    });
    setError('');
    setNotice('');
  }

  async function pickImage() {
    setError('');
    try {
      const res = await getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      upload.mutate(
        { uri: a.uri, name: a.name, mimeType: a.mimeType },
        { onSuccess: (key) => set({ imagePath: key }), onError: () => setError('تعذّر رفع الصورة.') },
      );
    } catch {
      setError('تعذّر اختيار الصورة.');
    }
  }

  function setButton(i: number, patch: Partial<PopupButton>) {
    set({ buttons: draft.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  }

  function submit() {
    setError('');
    setNotice('');
    const title = draft.title.trim();
    const video = draft.videoUrl.trim();
    const buttons = draft.buttons.map((b) => ({ label: b.label.trim(), url: b.url.trim() }));
    if (!title) return setError('اكتب عنوان النافذة.');
    if (video && !/^https:\/\/\S+$/i.test(video)) return setError('رابط المقطع يجب أن يبدأ بـ https://');
    for (const b of buttons) {
      if (!b.label) return setError('اكتب نص كل زر.');
      if (!buttonUrlOk(b.url)) return setError(`رابط الزر «${b.label}» غير صالح: https://… أو وجهة داخل التطبيق.`);
    }
    const endsAt =
      draft.duration === '0' ? (draft.id ? draft.endsAt : null) : new Date(Date.now() + Number(draft.duration) * 86_400_000).toISOString();
    save.mutate(
      {
        id: draft.id,
        title,
        body: draft.body.trim() || null,
        imagePath: draft.imagePath,
        videoUrl: video || null,
        buttons,
        audience: draft.audience,
        platform: draft.platform,
        startsAt: null,
        endsAt,
        active: draft.active,
      },
      {
        onSuccess: () => {
          setNotice(draft.id ? 'حُفظت التعديلات.' : 'نُشرت النافذة، وستظهر للمستخدمين عند فتح التطبيق.');
          setDraft(EMPTY);
        },
        onError: (e) => setError(staffErrorText(e, 'تعذّر الحفظ.')),
      },
    );
  }

  return (
    <AdminShell active="popups" breadcrumb="النوافذ المنبثقة">
      <Txt weight="display" size={27} color={colors.primaryTeal}>
        النوافذ المنبثقة
      </Txt>
      <Txt size={13} color={colors.textMuted} style={{ marginTop: 4, lineHeight: 21 }}>
        نافذة تظهر لكل مستخدم عند فتح التطبيق، حتى يغلقها أو يضغط أحد أزرارها، ثم لا تعود إليه.
      </Txt>

      <Card style={styles.card}>
        <Txt weight="semibold" size={15} color={colors.textInk}>
          {draft.id ? 'تعديل النافذة' : 'نافذة جديدة'}
        </Txt>

        <TextInput value={draft.title} onChangeText={(t) => set({ title: t })} placeholder="العنوان" placeholderTextColor={colors.textGhost} textAlign="right" maxLength={120} style={styles.input} />
        <TextInput value={draft.body} onChangeText={(t) => set({ body: t })} placeholder="النص (اختياري)" placeholderTextColor={colors.textGhost} textAlign="right" multiline maxLength={2000} style={[styles.input, { minHeight: 110, textAlignVertical: 'top' }]} />

        {draft.imagePath ? (
          <View style={styles.imageWrap}>
            {preview.data ? <Image source={{ uri: preview.data }} style={styles.image} resizeMode="contain" /> : null}
            <Pressable onPress={() => set({ imagePath: null })} accessibilityLabel="إزالة الصورة" style={styles.removeImage}>
              <Feather name="x" size={13} color={colors.onTealPrimary} />
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={pickImage} disabled={upload.isPending} style={({ pressed }) => [styles.soft, pressed && { opacity: 0.6 }]}>
            <Feather name="image" size={16} color={colors.primaryTeal} />
            <Txt size={13} weight="medium" color={colors.primaryTeal}>
              {upload.isPending ? 'جارٍ رفع الصورة...' : 'إضافة صورة (اختياري)'}
            </Txt>
          </Pressable>
        )}

        <TextInput value={draft.videoUrl} onChangeText={(t) => set({ videoUrl: t })} placeholder="رابط مقطع فيديو (اختياري) — يوتيوب أو رابط مباشر https://…" placeholderTextColor={colors.textGhost} textAlign="left" autoCapitalize="none" style={styles.input} />
        <Txt size={12} color={colors.textMuted}>
          {!draft.videoUrl.trim()
            ? 'يُشاهَد داخل التطبيق: رابط يوتيوب (عادي أو Shorts) أو رابط ملف فيديو mp4، مع زر «ملء الشاشة».'
            : videoSource(draft.videoUrl.trim())
              ? 'سيُشاهَد داخل النافذة نفسها.'
              : 'هذا الرابط ليس يوتيوب ولا ملف فيديو، فسيُفتح خارج التطبيق.'}
        </Txt>

        <Txt size={13} weight="semibold" color={colors.textSlate}>
          الأزرار (حتى ثلاثة)
        </Txt>
        {draft.buttons.map((b, i) => (
          <View key={i} style={styles.buttonBox}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput value={b.label} onChangeText={(t) => setButton(i, { label: t })} placeholder={`نص الزر ${arNum(i + 1)}`} placeholderTextColor={colors.textGhost} textAlign="right" maxLength={40} style={[styles.input, { flex: 1 }]} />
              <Pressable onPress={() => set({ buttons: draft.buttons.filter((_, j) => j !== i) })} accessibilityLabel="حذف الزر" hitSlop={8}>
                <Feather name="trash-2" size={16} color={colors.stateDanger} />
              </Pressable>
            </View>
            <TextInput value={b.url} onChangeText={(t) => setButton(i, { url: t })} placeholder="https://… أو اختر وجهة داخل التطبيق" placeholderTextColor={colors.textGhost} textAlign="left" autoCapitalize="none" style={styles.input} />
            <View style={styles.chips}>
              {IN_APP.map((d) => (
                <Pressable key={d.url} onPress={() => setButton(i, { url: d.url, label: b.label || d.label })} style={[styles.chip, b.url === d.url && styles.chipOn]}>
                  <Txt size={11.5} weight="medium" color={b.url === d.url ? colors.onTealPrimary : colors.textSlate}>
                    {d.label}
                  </Txt>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
        {draft.buttons.length < 3 ? (
          <Pressable onPress={() => set({ buttons: [...draft.buttons, { label: '', url: '' }] })} style={({ pressed }) => [styles.soft, pressed && { opacity: 0.6 }]}>
            <Feather name="plus" size={16} color={colors.primaryTeal} />
            <Txt size={13} weight="medium" color={colors.primaryTeal}>
              إضافة زر
            </Txt>
          </Pressable>
        ) : null}

        <Txt size={13} weight="semibold" color={colors.textSlate}>لمن تظهر</Txt>
        <Pills items={AUDIENCE} value={draft.audience} onPick={(k) => set({ audience: k })} small />
        <Pills items={PLATFORM} value={draft.platform} onPick={(k) => set({ platform: k })} small />
        <Txt size={13} weight="semibold" color={colors.textSlate}>مدة العرض</Txt>
        <Pills items={DURATION} value={draft.duration} onPick={(k) => set({ duration: k })} small />
        {draft.id && draft.endsAt && draft.duration === '0' ? (
          <Txt size={12} color={colors.textMuted}>تنتهي في {dateText(draft.endsAt)}</Txt>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Toggle value={draft.active} onValueChange={(v) => set({ active: v })} />
          <Txt size={13} color={colors.textInk}>{draft.active ? 'مفعّلة' : 'موقوفة'}</Txt>
        </View>

        {error ? <Txt size={12.5} color={colors.stateDanger}>{error}</Txt> : null}
        {notice ? <Txt size={12.5} color={colors.primaryTeal}>{notice}</Txt> : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={submit} disabled={save.isPending || upload.isPending} style={({ pressed }) => [styles.main, { opacity: pressed || save.isPending ? 0.7 : 1 }]}>
            <Txt weight="semibold" size={14} color={colors.onTealPrimary}>
              {save.isPending ? 'جارٍ الحفظ…' : draft.id ? 'حفظ التعديلات' : 'نشر النافذة'}
            </Txt>
          </Pressable>
          {draft.id ? (
            <Pressable onPress={() => setDraft(EMPTY)} style={[styles.main, { backgroundColor: colors.bgSand }]}>
              <Txt weight="medium" size={14} color={colors.textMuted}>إلغاء</Txt>
            </Pressable>
          ) : null}
        </View>
      </Card>

      <Txt weight="semibold" size={16} color={colors.textInk} style={{ marginTop: 12 }}>
        النوافذ السابقة
      </Txt>
      {list.isLoading ? <Txt size={13} color={colors.textMuted}>جارٍ التحميل…</Txt> : null}
      {list.data && list.data.length === 0 ? <Txt size={13} color={colors.textMuted}>لا توجد نوافذ بعد.</Txt> : null}
      {(list.data ?? []).map((p) => {
        const ended = !!p.endsAt && new Date(p.endsAt).getTime() < Date.now();
        const state = !p.active ? 'موقوفة' : ended ? 'انتهت' : 'تظهر الآن';
        return (
          <Card key={p.id} style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Txt weight="semibold" size={14.5} color={colors.textInk} style={{ flex: 1 }} numberOfLines={2}>
                {p.title}
              </Txt>
              <View style={[styles.badge, state === 'تظهر الآن' && { backgroundColor: 'rgba(31,74,66,0.1)' }]}>
                <Txt size={11} weight="semibold" color={state === 'تظهر الآن' ? colors.primaryTeal : colors.textMuted}>{state}</Txt>
              </View>
            </View>
            <Txt size={12} color={colors.textMuted}>
              {dateText(p.createdAt)} · {AUDIENCE.find((a) => a[0] === p.audience)?.[1]} · {PLATFORM.find((a) => a[0] === p.platform)?.[1]}
              {p.endsAt ? ` · حتى ${dateText(p.endsAt)}` : ''}
            </Txt>
            <Txt size={12.5} color={colors.textSlate}>
              تفاعل معها {arNum(p.seen)} · أغلقها {arNum(p.closed)}
              {p.buttons.map((b, i) => ` · «${b.label}» ${arNum(p.pressed[i] ?? 0)}`).join('')}
            </Txt>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Pressable onPress={() => edit(p)} style={styles.chip}>
                <Txt size={12} weight="medium" color={colors.primaryTeal}>تعديل</Txt>
              </Pressable>
              <Pressable
                onPress={() => save.mutate({ ...p, startsAt: null, active: !p.active })}
                style={styles.chip}
              >
                <Txt size={12} weight="medium" color={colors.primaryTeal}>{p.active ? 'إيقاف' : 'تفعيل'}</Txt>
              </Pressable>
              <Pressable onPress={() => setToDelete(p)} style={styles.chip}>
                <Txt size={12} weight="medium" color={colors.stateDanger}>حذف</Txt>
              </Pressable>
            </View>
          </Card>
        );
      })}

      <ConfirmDialog
        visible={!!toDelete}
        title="حذف النافذة"
        message="تُحذف النافذة وإحصاءاتها ولا تظهر لأحد بعد ذلك."
        pending={del.isPending}
        onConfirm={() => toDelete && del.mutate(toDelete.id, { onSettled: () => setToDelete(null) })}
        onCancel={() => setToDelete(null)}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, padding: 16, gap: 12 } as ViewStyle,
  input: {
    minHeight: 46,
    backgroundColor: colors.surfaceWhite,
    borderWidth: 1.5,
    borderColor: colors.borderSand2,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.textInk,
  },
  soft: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: radius.input,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderSand2,
  } as ViewStyle,
  imageWrap: { alignSelf: 'flex-start' } as ViewStyle,
  image: { width: 220, height: 140, borderRadius: radius.input, backgroundColor: colors.bgSand } as never,
  removeImage: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  buttonBox: { gap: 8, padding: 10, borderRadius: radius.input, backgroundColor: colors.bgSand } as ViewStyle,
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 } as ViewStyle,
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceWhite,
    borderWidth: 1,
    borderColor: colors.borderSand2,
  } as ViewStyle,
  chipOn: { backgroundColor: colors.primaryTeal, borderColor: colors.primaryTeal } as ViewStyle,
  main: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.input,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTeal,
  } as ViewStyle,
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.bgSand } as ViewStyle,
});
