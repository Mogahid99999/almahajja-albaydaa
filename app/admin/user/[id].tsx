/**
 * تفاصيل المستخدم — /admin/user/[id]  (admin only).
 *
 * Read: profile + totals + progress + quiz results (admin_user_detail RPC).
 * Actions (via the admin-users Edge Function): إيقاف/تفعيل، تعيين كلمة سر بدون
 * القديمة، تعديل الاسم/البريد، تغيير الدور. All rollups are server-side.
 */
import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type KeyboardTypeOptions,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { TextInput } from '@/components/ui/TextInput';

import { AdminShell } from '@/components/admin/AdminShell';
import { Pills } from '@/components/admin/quran/kit';
import { StreakRestore } from '@/components/admin/StreakRestore';
import { StudentQuran } from '@/components/admin/quran/StudentQuran';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, Divider, IconButton, ProgressBar, Txt } from '@/components/ui';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { splitPhone } from '@/constants/countries';
import { isPhoneEntryValid } from '@/lib/phone';
import { colors, radius } from '@/constants/theme';
import { useAdminOnly } from '@/hooks/useAdminGuard';
import { appLine, updateLine } from '@/components/admin/appLine';
import { useAdminLiveSpeaker, useAdminUserActions, useAdminUserApps, useAdminUserDetail } from '@/hooks/useAdminUsers';
import { arDate, arDuration, arNum, arSince } from '@/lib/format';
import type { AppRole } from '@/api/auth';
import type { AdminUserProfile } from '@/api/types';

const STATUS_META: Record<string, { label: string; bg: string; fg: string }> = {
  active: { label: 'نشط', bg: 'rgba(31,138,91,0.12)', fg: colors.stateSuccess },
  inactive: { label: 'غير نشط', bg: 'rgba(154,143,124,0.16)', fg: colors.textFaint },
  banned: { label: 'محظور', bg: 'rgba(184,92,74,0.14)', fg: colors.stateDanger },
};

const ROLES: { key: AppRole; label: string }[] = [
  { key: 'student', label: 'طالب' },
  { key: 'publisher', label: 'ناشر' },
  { key: 'sheikh', label: 'شيخ' },
  { key: 'admin', label: 'مدير' },
];

const GENDERS: { key: 'male' | 'female'; label: string }[] = [
  { key: 'male', label: 'ذكر' },
  { key: 'female', label: 'أنثى' },
];

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Txt size={13} color={colors.textInk} style={{ flex: 1, textAlign: 'right', writingDirection: 'rtl' }} numberOfLines={1}>
        {value}
      </Txt>
      <Txt size={12} color={colors.textMuted}>
        {label}
      </Txt>
    </View>
  );
}

function EditableField({
  label,
  initial,
  placeholder,
  actionLabel,
  onSave,
  pending,
  secure,
  keyboardType,
  clearOnSave,
  validate,
}: {
  label: string;
  initial: string;
  placeholder: string;
  actionLabel: string;
  onSave: (value: string) => void;
  pending: boolean;
  secure?: boolean;
  keyboardType?: KeyboardTypeOptions;
  clearOnSave?: boolean;
  validate: (value: string, initial: string) => boolean;
}) {
  const [val, setVal] = useState(initial);
  const ok = validate(val, initial) && !pending;
  return (
    <View style={{ gap: 6 }}>
      <Txt size={12} color={colors.textMuted}>
        {label}
      </Txt>
      <View style={styles.editRow}>
        <TextInput
          value={val}
          onChangeText={setVal}
          placeholder={placeholder}
          placeholderTextColor={colors.textGhost}
          secureTextEntry={secure}
          keyboardType={keyboardType}
          autoCapitalize="none"
          style={styles.input}
        />
        <Pressable
          disabled={!ok}
          onPress={() => {
            onSave(val.trim());
            if (clearOnSave) setVal('');
          }}
          style={[styles.saveBtn, !ok && { opacity: 0.4 }]}
        >
          <Txt size={12} weight="semibold" color={colors.onTealPrimary}>
            {actionLabel}
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Phone edit row — split out from `EditableField` because a phone number
 * needs a country picker (see `PhoneInput`), not a bare text field. `initial`
 * is the full stored digits (e.g. "966512345678"); split back into a country
 * code + local number to pre-fill the picker.
 */
function PhoneEditableField({
  label,
  initial,
  actionLabel,
  onSave,
  pending,
}: {
  label: string;
  initial: string;
  actionLabel: string;
  onSave: (phone: string, countryCode: string) => void;
  pending: boolean;
}) {
  const start = splitPhone(initial);
  const [local, setLocal] = useState(start.local);
  const [countryCode, setCountryCode] = useState(start.countryCode);
  const ok =
    isPhoneEntryValid(local, countryCode) &&
    (local !== start.local || countryCode !== start.countryCode) &&
    !pending;
  return (
    <View style={{ gap: 6 }}>
      <Txt size={12} color={colors.textMuted}>
        {label}
      </Txt>
      <View style={styles.editRow}>
        <View style={{ flex: 1 }}>
          <PhoneInput
            countryCode={countryCode}
            onChangeCountryCode={setCountryCode}
            value={local}
            onChangeValue={setLocal}
            placeholder="9xxxxxxxx"
            height={44}
          />
        </View>
        <Pressable
          disabled={!ok}
          onPress={() => onSave(local, countryCode)}
          style={[styles.saveBtn, !ok && { opacity: 0.4 }]}
        >
          <Txt size={12} weight="semibold" color={colors.onTealPrimary}>
            {actionLabel}
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}

export default function AdminUserDetailScreen() {
  useAdminOnly();
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const userId = String(id);
  const router = useRouter();
  const { data, isLoading } = useAdminUserDetail(userId);
  const actions = useAdminUserActions(userId);
  const [notice, setNotice] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [pendingBanAction, setPendingBanAction] = useState<'ban' | 'unban' | null>(null);
  const [pendingRole, setPendingRole] = useState<{ key: AppRole; label: string } | null>(null);
  const [pendingGender, setPendingGender] = useState<{ key: 'male' | 'female'; label: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);

  const profile = data?.profile;

  const flash = (msg: string, type: 'success' | 'error' = 'success') => {
    setNotice({ msg, type });
    setTimeout(() => setNotice(null), 3000);
  };

  const onError = (e: unknown) => flash((e as Error).message, 'error');

  return (
    <AdminShell active="users" breadcrumb="تفاصيل المستخدم">
      <View style={styles.headerRow}>
        <IconButton icon="chevron-right" onPress={() => router.back()} accessibilityLabel="رجوع" />
        <Txt weight="display" size={22} color={colors.primaryTeal} numberOfLines={1} style={{ flex: 1 }}>
          {profile?.displayName || 'تفاصيل المستخدم'}
        </Txt>
      </View>

      {notice && (
        <View style={[styles.notice, notice.type === 'error' && styles.noticeError]}>
          <Feather
            name={notice.type === 'error' ? 'alert-circle' : 'check'}
            size={14}
            color={notice.type === 'error' ? colors.stateDanger : colors.stateSuccess}
          />
          <Txt size={12} color={notice.type === 'error' ? colors.stateDanger : colors.stateSuccess}>
            {notice.msg}
          </Txt>
        </View>
      )}

      <View style={{ marginBottom: 12 }}>
        <Pills items={[['account', 'الحساب'], ['quran', 'القرآن الكريم']] as const} value={tab === 'quran' ? 'quran' : 'account'}
          onPick={(t) => router.setParams({ tab: t === 'quran' ? 'quran' : undefined } as never)} />
      </View>

      {tab === 'quran' ? (
        <StudentQuran id={userId} />
      ) : isLoading || !profile ? (
        <Txt size={13} color={colors.textMuted} align="center" style={{ paddingVertical: 24 }}>
          جارٍ التحميل…
        </Txt>
      ) : (
        <>
          <ProfileCard profile={profile} />
          <TotalsCard
            completed={data!.totals.completedLectures}
            inProgress={data!.totals.inProgressLectures}
            passed={data!.totals.passedQuizzes}
          />

          {/* Account actions */}
          <Txt weight="semibold" size={15} color={colors.textInk} style={styles.heading}>
            إجراءات الحساب
          </Txt>
          <Card style={{ gap: 16 }}>
            {/* Ban / unban */}
            <Pressable
              disabled={actions.ban.isPending || actions.unban.isPending}
              onPress={() => setPendingBanAction(profile.status === 'banned' ? 'unban' : 'ban')}
              style={[
                styles.wideBtn,
                {
                  backgroundColor:
                    profile.status === 'banned' ? colors.primaryTeal : 'rgba(184,92,74,0.12)',
                },
              ]}
            >
              <Feather
                name={profile.status === 'banned' ? 'unlock' : 'slash'}
                size={16}
                color={profile.status === 'banned' ? colors.onTealPrimary : colors.stateDanger}
              />
              <Txt
                size={13}
                weight="semibold"
                color={profile.status === 'banned' ? colors.onTealPrimary : colors.stateDanger}
              >
                {profile.status === 'banned' ? 'تفعيل الحساب' : 'إيقاف الحساب'}
              </Txt>
            </Pressable>

            {/* Role */}
            <View style={{ gap: 8 }}>
              <Txt size={12} color={colors.textMuted}>
                الدور
              </Txt>
              <View style={styles.roleRow}>
                {ROLES.map((r) => {
                  const active = r.key === profile.role;
                  return (
                    <Pressable
                      key={r.key}
                      disabled={active || actions.setRole.isPending}
                      onPress={() => setPendingRole(r)}
                      style={[styles.roleChip, active && styles.roleChipActive]}
                    >
                      <Txt
                        size={12}
                        weight={active ? 'semibold' : 'regular'}
                        color={active ? colors.onTealPrimary : colors.textMuted}
                      >
                        {r.label}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* «متحدث دائم في البثوث» (0163) — students only; staff already moderate. */}
            {profile.role === 'student' && (
              <LiveSpeakerToggle userId={userId} onDone={flash} onError={onError} />
            )}

            {/* Delete account — permanent, cascades all personal data (mirrors
                the in-app self-delete flow, now admin-only per product decision). */}
            <Pressable
              disabled={actions.deleteUser.isPending}
              onPress={() => setPendingDelete(true)}
              style={[styles.wideBtn, { backgroundColor: 'rgba(184,92,74,0.12)' }]}
            >
              <Feather name="trash-2" size={16} color={colors.stateDanger} />
              <Txt size={13} weight="semibold" color={colors.stateDanger}>
                حذف الحساب نهائيًا
              </Txt>
            </Pressable>
          </Card>

          <Txt weight="semibold" size={15} color={colors.textInk} style={styles.heading}>
            المداومة
          </Txt>
          <Card>
            <StreakRestore userId={userId} onDone={flash} onError={onError} />
          </Card>

          {/* Edit data */}
          <Txt weight="semibold" size={15} color={colors.textInk} style={styles.heading}>
            تعديل البيانات
          </Txt>
          <Card style={{ gap: 16 }}>
            <EditableField
              label="الاسم"
              initial={profile.displayName ?? ''}
              placeholder="الاسم"
              actionLabel="حفظ"
              pending={actions.setName.isPending}
              validate={(v, i) => v.trim().length > 0 && v.trim() !== i}
              onSave={(v) => actions.setName.mutate(v, { onSuccess: () => flash('تم حفظ الاسم'), onError })}
            />
            <Divider />
            <EditableField
              label="البريد الإلكتروني"
              initial={profile.email ?? ''}
              placeholder="name@example.com"
              actionLabel="حفظ"
              keyboardType="email-address"
              pending={actions.setEmail.isPending}
              validate={(v, i) => /.+@.+\..+/.test(v.trim()) && v.trim() !== i}
              onSave={(v) => actions.setEmail.mutate(v, { onSuccess: () => flash('تم تحديث البريد'), onError })}
            />
            <Divider />
            <PhoneEditableField
              label="رقم الهاتف (بدون إرسال تحقق)"
              initial={profile.phone ?? ''}
              actionLabel="حفظ"
              pending={actions.setPhone.isPending}
              onSave={(phone, countryCode) =>
                actions.setPhone.mutate(
                  { phone, countryCode },
                  { onSuccess: () => flash('تم تحديث رقم الهاتف'), onError },
                )
              }
            />
            <Divider />
            <View style={{ gap: 8 }}>
              <Txt size={12} color={colors.textMuted}>
                النوع
              </Txt>
              <View style={styles.roleRow}>
                {GENDERS.map((g) => {
                  const active = g.key === profile.gender;
                  return (
                    <Pressable
                      key={g.key}
                      disabled={active || actions.setGender.isPending}
                      onPress={() => setPendingGender(g)}
                      style={[styles.roleChip, active && styles.roleChipActive]}
                    >
                      <Txt
                        size={12}
                        weight={active ? 'semibold' : 'regular'}
                        color={active ? colors.onTealPrimary : colors.textMuted}
                      >
                        {g.label}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Divider />
            <EditableField
              label="كلمة سر جديدة (بدون معرفة القديمة)"
              initial=""
              placeholder="٦ أحرف على الأقل"
              actionLabel="تعيين"
              secure
              clearOnSave
              pending={actions.setPassword.isPending}
              validate={(v) => v.trim().length >= 6}
              onSave={(v) =>
                actions.setPassword.mutate(v, { onSuccess: () => flash('تم تعيين كلمة السر'), onError })
              }
            />
          </Card>

          {/* Progress */}
          <Txt weight="semibold" size={15} color={colors.textInk} style={styles.heading}>
            {`التقدم (${arNum(data!.progress.length)})`}
          </Txt>
          {data!.progress.length === 0 ? (
            <Card>
              <Txt size={13} color={colors.textMuted} align="center">
                لا تقدم بعد.
              </Txt>
            </Card>
          ) : (
            <Card padded={false}>
              {data!.progress.map((p, i) => {
                const pct = p.durationSec && p.durationSec > 0 ? p.positionSec / p.durationSec : 0;
                return (
                  <React.Fragment key={p.lectureId}>
                    <View style={styles.progressRow}>
                      <View style={styles.progressHead}>
                        {p.completed ? (
                          <Feather name="check-circle" size={15} color={colors.stateSuccess} />
                        ) : (
                          <Feather name="circle" size={15} color={colors.textGhost} />
                        )}
                        <View style={{ flex: 1 }}>
                          <Txt size={13} color={colors.textInk} numberOfLines={1}>
                            {p.lectureTitle}
                          </Txt>
                          {p.sectionTitle && (
                            <Txt size={11} color={colors.textFaint} numberOfLines={1} style={{ marginTop: 1 }}>
                              {p.sectionTitle}
                            </Txt>
                          )}
                        </View>
                        <Txt size={11} color={colors.textFaint} tabular>
                          {p.completed ? 'مكتمل' : arDuration(p.positionSec)}
                        </Txt>
                      </View>
                      {!p.completed && pct > 0 && (
                        <ProgressBar value={pct} style={{ marginTop: 8 }} />
                      )}
                    </View>
                    {i < data!.progress.length - 1 && <Divider />}
                  </React.Fragment>
                );
              })}
            </Card>
          )}

          {/* Quiz results */}
          <Txt weight="semibold" size={15} color={colors.textInk} style={styles.heading}>
            {`نتائج الاختبارات (${arNum(data!.quizResults.length)})`}
          </Txt>
          {data!.quizResults.length === 0 ? (
            <Card style={{ marginBottom: 20 }}>
              <Txt size={13} color={colors.textMuted} align="center">
                لم يدخل أي اختبار بعد.
              </Txt>
            </Card>
          ) : (
            <Card padded={false} style={{ marginBottom: 20 }}>
              {data!.quizResults.map((q, i) => (
                <React.Fragment key={`${q.quizTitle}-${i}`}>
                  <View style={styles.quizRow}>
                    <View
                      style={[
                        styles.badge,
                        {
                          // passed is null only while written answers await a
                          // grader (0166) — never read that as راسب.
                          backgroundColor:
                            q.passed == null
                              ? 'rgba(176,137,79,0.12)'
                              : q.passed
                                ? 'rgba(31,138,91,0.12)'
                                : 'rgba(184,92,74,0.12)',
                        },
                      ]}
                    >
                      <Txt
                        size={11}
                        weight="semibold"
                        color={
                          q.passed == null
                            ? colors.accentBrassMuted
                            : q.passed
                              ? colors.stateSuccess
                              : colors.stateDanger
                        }
                      >
                        {q.passed == null ? 'بانتظار التصحيح' : q.passed ? 'ناجح' : 'راسب'}
                      </Txt>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Txt size={13} color={colors.textInk} numberOfLines={1}>
                        {q.quizTitle}
                      </Txt>
                      <Txt size={11} color={colors.textFaint} style={{ marginTop: 1 }}>
                        {arDate(q.submittedAt)}
                      </Txt>
                    </View>
                    {q.score !== null && (
                      <Txt size={13} weight="semibold" color={colors.primaryTeal} tabular>
                        {arNum(q.score)}
                      </Txt>
                    )}
                  </View>
                  {i < data!.quizResults.length - 1 && <Divider />}
                </React.Fragment>
              ))}
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        visible={!!pendingBanAction}
        title={pendingBanAction === 'unban' ? 'تفعيل الحساب' : 'إيقاف الحساب'}
        message={
          pendingBanAction === 'unban'
            ? 'سيتمكن الطالب من الدخول مجددًا.'
            : 'لن يتمكن الطالب من الدخول حتى تُفعّل الحساب.'
        }
        confirmLabel={pendingBanAction === 'unban' ? 'تفعيل' : 'إيقاف'}
        destructive={pendingBanAction !== 'unban'}
        pending={actions.ban.isPending || actions.unban.isPending}
        onConfirm={() => {
          const banned = pendingBanAction === 'unban';
          (banned ? actions.unban : actions.ban).mutate(undefined, {
            onSuccess: () => flash(banned ? 'تم تفعيل الحساب' : 'تم إيقاف الحساب'),
            onError,
            onSettled: () => setPendingBanAction(null),
          });
        }}
        onCancel={() => setPendingBanAction(null)}
      />

      <ConfirmDialog
        visible={!!pendingRole}
        title="تغيير الدور"
        message={`تعيين هذا الحساب كـ«${pendingRole?.label ?? ''}»؟`}
        confirmLabel="تأكيد"
        destructive={false}
        pending={actions.setRole.isPending}
        onConfirm={() => {
          if (!pendingRole) return;
          actions.setRole.mutate(pendingRole.key, {
            onSuccess: () => flash('تم تغيير الدور'),
            onError,
            onSettled: () => setPendingRole(null),
          });
        }}
        onCancel={() => setPendingRole(null)}
      />

      <ConfirmDialog
        visible={!!pendingGender}
        title="تغيير النوع"
        message={`تعيين نوع هذا الحساب كـ«${pendingGender?.label ?? ''}»؟`}
        confirmLabel="تأكيد"
        destructive={false}
        pending={actions.setGender.isPending}
        onConfirm={() => {
          if (!pendingGender) return;
          actions.setGender.mutate(pendingGender.key, {
            onSuccess: () => flash('تم تغيير النوع'),
            onError,
            onSettled: () => setPendingGender(null),
          });
        }}
        onCancel={() => setPendingGender(null)}
      />

      <ConfirmDialog
        visible={pendingDelete}
        title="حذف الحساب نهائيًا"
        message="سيُحذف هذا الحساب وجميع بياناته — التقدم والملاحظات والأسئلة والإشعارات — حذفًا نهائيًا لا رجعة فيه."
        confirmLabel="حذف الحساب"
        destructive
        pending={actions.deleteUser.isPending}
        onConfirm={() => {
          actions.deleteUser.mutate(undefined, {
            onSuccess: () => router.replace('/admin/users'),
            onError,
            onSettled: () => setPendingDelete(false),
          });
        }}
        onCancel={() => setPendingDelete(false)}
      />
    </AdminShell>
  );
}

/**
 * 0163: the student joins every live session as a speaker (mic closed) — no
 * hand, no approval — without becoming staff. Enforced by live-token; a
 * moderator can still demote him for one session.
 */
function LiveSpeakerToggle({
  userId,
  onDone,
  onError,
}: {
  userId: string;
  onDone: (msg: string) => void;
  onError: (e: unknown) => void;
}) {
  const { query, toggle } = useAdminLiveSpeaker(userId);
  const on = query.data === true;
  const busy = query.isLoading || toggle.isPending;
  return (
    <View style={{ gap: 8 }}>
      <Txt size={12} color={colors.textMuted}>
        التحدث في البثوث
      </Txt>
      <Pressable
        disabled={busy}
        onPress={() =>
          toggle.mutate(!on, {
            onSuccess: (v) => onDone(v ? 'أصبح متحدثاً دائماً في البثوث' : 'أُلغي التحدث الدائم'),
            onError,
          })
        }
        style={[
          styles.wideBtn,
          { backgroundColor: on ? colors.primaryTeal : colors.surfaceInset },
          busy && { opacity: 0.5 },
        ]}
      >
        <Feather name={on ? 'mic' : 'mic-off'} size={16} color={on ? colors.onTealPrimary : colors.textMuted} />
        <Txt size={13} weight="semibold" color={on ? colors.onTealPrimary : colors.textInk}>
          {on ? 'متحدث دائم — إلغاء' : 'السماح بالتحدث الدائم في كل البثوث'}
        </Txt>
      </Pressable>
      <Txt size={11} color={colors.textFaint}>
        يدخل كل بث متحدثاً (المايك مغلق) دون طلب أو إذن، ويبقى للمشرف أن يعيده مستمعاً في البث الواحد.
      </Txt>
    </View>
  );
}

function ProfileCard({ profile }: { profile: AdminUserProfile }) {
  const st = STATUS_META[profile.status] ?? STATUS_META.active;
  const gender = profile.gender === 'male' ? 'ذكر' : profile.gender === 'female' ? 'أنثى' : '—';
  const goal =
    profile.weeklyGoalTarget != null
      ? `${arNum(profile.weeklyGoalTarget)} ${profile.weeklyGoalMetric === 'minutes' ? 'دقيقة' : 'درساً'}`
      : 'لا هدف';
  return (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      <View style={styles.profileHead}>
        <View style={[styles.badge, { backgroundColor: st.bg }]}>
          <Txt size={11} weight="semibold" color={st.fg}>
            {st.label}
          </Txt>
        </View>
        <Txt size={13} color={colors.textMuted} style={{ flex: 1 }} numberOfLines={1}>
          {profile.email || profile.phone || 'حساب ضيف (بدون بريد)'}
        </Txt>
      </View>
      <Divider />
      <View style={{ padding: 16, gap: 2 }}>
        <InfoRow label="النوع" value={gender} />
        <InfoRow label="تاريخ التسجيل" value={arDate(profile.createdAt)} />
        <InfoRow label="آخر دخول" value={arSince(profile.lastOpenedAt)} />
        <AppRows userId={profile.id} />
        <InfoRow label="آخر تسجيل دخول" value={arDate(profile.lastSignInAt)} />
        <InfoRow label="المداومة الحالية" value={`${arNum(profile.currentStreak)} يوماً`} />
        <InfoRow label="الهدف الأسبوعي" value={goal} />
      </View>
    </Card>
  );
}

/** The version he runs now: a phone per platform, the last one used first. */
function AppRows({ userId }: { userId: string }) {
  const { data, isError } = useAdminUserApps(userId);
  if (!data?.length) return <InfoRow label="إصدار التطبيق" value={isError ? 'تعذّر التحميل' : data ? 'لم يصل بعد' : '…'} />;
  return (
    <>
      {data.map((x) => (
        <React.Fragment key={x.pf}>
          <InfoRow label="إصدار التطبيق" value={appLine(x)} />
          <InfoRow label="آخر تحديث وصله" value={updateLine(x)} />
        </React.Fragment>
      ))}
    </>
  );
}

function TotalsCard({
  completed,
  inProgress,
  passed,
}: {
  completed: number;
  inProgress: number;
  passed: number;
}) {
  return (
    <View style={styles.totalsRow}>
      <Totals label="دروس مكتملة" value={completed} />
      <Totals label="قيد المتابعة" value={inProgress} />
      <Totals label="اختبارات مجتازة" value={passed} />
    </View>
  );
}

function Totals({ label, value }: { label: string; value: number }) {
  return (
    <Card style={styles.totalTile}>
      <Txt weight="display" size={24} color={colors.primaryTeal} style={{ lineHeight: 30 }}>
        {arNum(value)}
      </Txt>
      <Txt size={11} color={colors.textMuted} align="center">
        {label}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  } as ViewStyle,

  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(31,138,91,0.1)',
    borderRadius: radius.sm,
    padding: 12,
    marginBottom: 14,
  } as ViewStyle,

  noticeError: {
    backgroundColor: 'rgba(184,92,74,0.1)',
  } as ViewStyle,

  heading: { marginBottom: 12, marginTop: 20 } as TextStyle,

  profileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
  } as ViewStyle,

  // Label right / value left: plain 'row' is RTL on native (forced) AND on web
  // (the document is dir="rtl"), so no per-platform branching is needed.
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 7,
  } as ViewStyle,

  totalsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  } as ViewStyle,

  totalTile: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  } as ViewStyle,

  wideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: radius.input,
  } as ViewStyle,

  roleRow: {
    flexDirection: 'row',
    gap: 8,
  } as ViewStyle,

  roleChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceInset,
  } as ViewStyle,

  roleChipActive: { backgroundColor: colors.primaryTeal } as ViewStyle,

  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  } as ViewStyle,

  input: {
    flex: 1,
    fontFamily: 'IBMPlexSansArabic_400Regular',
    fontSize: 14,
    color: colors.textInk,
    textAlign: 'right',
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSand,
    borderRadius: radius.input,
    paddingHorizontal: 12,
    height: 44,
  } as TextStyle,

  saveBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.input,
    backgroundColor: colors.primaryTeal,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,

  progressRow: { paddingHorizontal: 16, paddingVertical: 12 } as ViewStyle,

  progressHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  } as ViewStyle,

  quizRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  } as ViewStyle,

  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  } as ViewStyle,
});
