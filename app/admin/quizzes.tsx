/**
 * Admin quizzes list — /admin/quizzes (PRD §12.1/§12.5 entry point).
 *
 * Quizzes grouped by section with status pills, quick publish/unpublish,
 * results link, edit and delete. Creation happens in /admin/quiz-edit.
 */
import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import type { AdminQuizRow } from '@/api/types';
import { AdminShell } from '@/components/admin/AdminShell';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, Divider, Txt } from '@/components/ui';
import { colors, radius, shadows } from '@/constants/theme';
import {
  useAdminQuizzes,
  useDeleteQuiz,
  usePendingGradings,
  useSetQuizAvailability,
  useSetQuizStatus,
} from '@/hooks/useQuizzes';
import { useSetQuizHomePinned } from '@/hooks/useHomeQuizzes';
import { QUIZ_AVAILABILITY_META } from '@/components/quiz/quizAvailability';
import { arNum, arQuestionCount } from '@/lib/format';

/** Same breakpoint as the lectures list: below it, row buttons get their own line. */
const ROW_COMPACT_BREAKPOINT = 640;

function StatusPill({ status }: { status: 'draft' | 'published' }) {
  const published = status === 'published';
  return (
    <View
      style={{
        backgroundColor: published ? 'rgba(31,138,91,0.12)' : colors.surfaceInset,
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <Txt size={11} weight="semibold" color={published ? colors.stateSuccess : colors.textMuted}>
        {published ? 'منشور' : 'مسودة'}
      </Txt>
    </View>
  );
}

/** 0185: this quiz is pinned on Home as a card. */
function HomePill() {
  return (
    <View
      style={{
        backgroundColor: 'rgba(31,74,66,0.09)',
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <Txt size={11} weight="semibold" color={colors.primaryTeal}>
        في الرئيسية
      </Txt>
    </View>
  );
}

function AvailabilityPill({ quiz }: { quiz: AdminQuizRow }) {
  const meta = QUIZ_AVAILABILITY_META[quiz.availability];
  return (
    <View
      style={{
        backgroundColor: meta.bg,
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <Txt size={11} weight="semibold" color={meta.fg}>
        {meta.label}
      </Txt>
    </View>
  );
}

function QuizRow({
  quiz,
  onTogglePublish,
  onToggleAvailability,
  onToggleHome,
  onDelete,
}: {
  quiz: AdminQuizRow;
  onTogglePublish: () => void;
  onToggleAvailability: () => void;
  /** 0185: pin / unpin on Home. */
  onToggleHome: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  // A scheduled window is managed in the editor (needs date pickers); the quick
  // toggle only flips open↔closed for the always-on modes.
  const canQuickToggle = quiz.availabilityMode !== 'scheduled';
  const isClosed = quiz.availabilityMode === 'closed';
  // On a phone the title shared one line with two pills and five buttons and
  // shrank to «اختبار ال.» (2026-11-18): there the buttons drop to their own
  // line and the title may take two lines — same as the lectures list.
  const compact = useWindowDimensions().width < ROW_COMPACT_BREAKPOINT;

  return (
    <View style={[styles.row, compact && styles.rowCompact]}>
      <View style={[{ gap: 4 }, compact ? null : { flex: 1 }]}>
        <View style={styles.titleLine}>
          <Txt
            size={14}
            weight="semibold"
            color={colors.textInk}
            numberOfLines={compact ? 2 : 1}
            style={{ flexShrink: 1 }}
          >
            {quiz.title}
          </Txt>
          <StatusPill status={quiz.status} />
          <AvailabilityPill quiz={quiz} />
          {quiz.homePinned ? <HomePill /> : null}
        </View>
        <Txt size={11.5} color={colors.textMuted} tabular>
          {`${arQuestionCount(quiz.questionCount)} · درجة النجاح: ${arNum(quiz.passScore)}`}
        </Txt>
      </View>

      <View style={[styles.actions, compact && styles.actionsCompact]}>
        {canQuickToggle ? (
          <Pressable
            onPress={onToggleAvailability}
            accessibilityLabel={isClosed ? 'فتح الاختبار' : 'إغلاق الاختبار'}
            style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
          >
            <Feather
              name={isClosed ? 'unlock' : 'lock'}
              size={15}
              color={isClosed ? colors.stateSuccess : colors.accentBrassMuted}
            />
          </Pressable>
        ) : null}
        <Pressable
          onPress={onToggleHome}
          accessibilityLabel={quiz.homePinned ? 'إلغاء التثبيت من الرئيسية' : 'تثبيت في الرئيسية'}
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
        >
          <Feather name="home" size={15} color={quiz.homePinned ? colors.primaryTeal : colors.textGhost} />
        </Pressable>
        <Pressable
          onPress={onTogglePublish}
          accessibilityLabel={quiz.status === 'published' ? 'إلغاء النشر' : 'نشر'}
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
        >
          <Feather
            name={quiz.status === 'published' ? 'eye-off' : 'send'}
            size={15}
            color={quiz.status === 'published' ? colors.textMuted : colors.stateSuccess}
          />
        </Pressable>
        <Pressable
          onPress={() =>
            router.push(`/admin/quiz-results?id=${quiz.id}` as Parameters<typeof router.push>[0])
          }
          accessibilityLabel="النتائج"
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
        >
          <Feather name="bar-chart-2" size={15} color={colors.accentBrassMuted} />
        </Pressable>
        <Pressable
          onPress={() =>
            router.push(`/admin/quiz-edit?id=${quiz.id}` as Parameters<typeof router.push>[0])
          }
          accessibilityLabel="تعديل"
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
        >
          <Feather name="edit-2" size={15} color={colors.primaryTeal} />
        </Pressable>
        <Pressable
          onPress={onDelete}
          accessibilityLabel="حذف"
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
        >
          <Feather name="trash-2" size={15} color={colors.stateDanger} />
        </Pressable>
      </View>
    </View>
  );
}

export default function AdminQuizzesScreen() {
  const router = useRouter();
  const { data: quizzes = [], isLoading } = useAdminQuizzes();
  // 0166: written answers waiting for a grader (admin · sheikh · publisher).
  const { data: pendingGradings = [] } = usePendingGradings();
  const deleteQuiz = useDeleteQuiz();
  const setStatus = useSetQuizStatus();
  const setAvailability = useSetQuizAvailability();
  const setHomePinned = useSetQuizHomePinned();
  const [pendingDelete, setPendingDelete] = useState<AdminQuizRow | null>(null);
  // Publishing fans out a real push notification to every opted-in student
  // (0018_quiz_publish_notify.sql) — confirm before that transition, same as
  // lectures. Unpublishing never notifies, so it goes through immediately.
  const [pendingPublish, setPendingPublish] = useState<AdminQuizRow | null>(null);
  // Unpublishing hides the quiz from every student at once. It used to be one
  // tap on the list icon, and quizzes were turned into drafts by accident from
  // the app (2026-11-15, 2026-11-17), so it asks first too.
  const [pendingUnpublish, setPendingUnpublish] = useState<AdminQuizRow | null>(null);

  function handleTogglePublish(quiz: AdminQuizRow) {
    if (quiz.status === 'published') {
      setPendingUnpublish(quiz);
      return;
    }
    setPendingPublish(quiz);
  }

  function publish(notifyOnPublish: boolean) {
    if (!pendingPublish) return;
    setStatus.mutate(
      { quizId: pendingPublish.id, status: 'published', notifyOnPublish },
      { onSettled: () => setPendingPublish(null) },
    );
  }

  // Closing stops every student from starting the quiz — confirm it like an
  // unpublish. Re-opening is harmless and stays one tap.
  const [pendingClose, setPendingClose] = useState<AdminQuizRow | null>(null);

  function handleToggleAvailability(quiz: AdminQuizRow) {
    if (quiz.availabilityMode !== 'closed') {
      setPendingClose(quiz);
      return;
    }
    setAvailability.mutate({ quizId: quiz.id, mode: 'open' });
  }

  const groups = useMemo(() => {
    const bySection = new Map<string, { title: string; rows: AdminQuizRow[] }>();
    for (const quiz of quizzes) {
      const key = quiz.sectionId;
      if (!bySection.has(key)) {
        bySection.set(key, { title: quiz.sectionTitle ?? 'بدون قسم', rows: [] });
      }
      bySection.get(key)!.rows.push(quiz);
    }
    return [...bySection.values()];
  }, [quizzes]);

  const renderGroup = useCallback(
    ({ item: group }: { item: { title: string; rows: AdminQuizRow[] } }) => (
      <View>
        <Txt weight="semibold" size={15} color={colors.textInk} style={{ marginBottom: 10 }}>
          {group.title}
        </Txt>
        <Card padded={false} style={{ overflow: 'hidden', maxWidth: 860 }}>
          {group.rows.map((quiz, idx) => (
            <React.Fragment key={quiz.id}>
              {idx > 0 ? <Divider /> : null}
              <QuizRow
                quiz={quiz}
                onTogglePublish={() => handleTogglePublish(quiz)}
                onToggleAvailability={() => handleToggleAvailability(quiz)}
                onToggleHome={() => setHomePinned.mutate({ quizId: quiz.id, pinned: !quiz.homePinned })}
                onDelete={() => setPendingDelete(quiz)}
              />
            </React.Fragment>
          ))}
        </Card>
      </View>
    ),
    [],
  );

  // Title first (the RTL start) and the buttons after it; on a phone the buttons
  // wrap under the title instead of covering it (2026-11-18).
  const header = (
    <View style={styles.pageHeader}>
      <View style={styles.headerTitle}>
        <Txt weight="display" size={27} color={colors.primaryTeal}>
          الاختبارات
        </Txt>
        <Txt size={13} color={colors.textMuted} style={{ marginTop: 4 }}>
          {`${arNum(quizzes.length)} اختبار · تُعرض للطلاب على صفحة القسم بعد النشر`}
        </Txt>
      </View>
      <View style={styles.headerActions}>
        <Pressable
          onPress={() => router.push('/admin/quiz-edit' as Parameters<typeof router.push>[0])}
          style={({ pressed }) => [styles.createBtn, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
        >
          <Feather name="plus" size={16} color={colors.onTealPrimary} style={{ marginLeft: 6 }} />
          <Txt weight="semibold" size={14} color={colors.onTealPrimary}>
            اختبار جديد
          </Txt>
        </Pressable>
        <Pressable
          onPress={() => router.push('/admin/quiz-grading' as Parameters<typeof router.push>[0])}
          style={({ pressed }) => [
            styles.gradingBtn,
            pendingGradings.length > 0 && styles.gradingBtnActive,
            pressed && { opacity: 0.85 },
          ]}
          accessibilityRole="button"
        >
          <Feather
            name="edit-3"
            size={15}
            color={pendingGradings.length > 0 ? colors.accentBrassMuted : colors.textMuted}
            style={{ marginLeft: 6 }}
          />
          <Txt
            weight="semibold"
            size={13.5}
            color={pendingGradings.length > 0 ? colors.accentBrassMuted : colors.textMuted}
          >
            {pendingGradings.length > 0
              ? `بانتظار التصحيح (${arNum(pendingGradings.length)})`
              : 'بانتظار التصحيح'}
          </Txt>
        </Pressable>
      </View>
    </View>
  );

  return (
    <AdminShell active="quizzes" breadcrumb="الاختبارات" scroll={false}>
      <FlatList
        style={{ flex: 1 }}
        data={groups}
        keyExtractor={(group) => group.title + group.rows[0].id}
        renderItem={renderGroup}
        ItemSeparatorComponent={() => <View style={{ height: 24 }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          isLoading ? (
            <Card>
              <Txt size={13} color={colors.textGhost} align="center">
                جارٍ التحميل...
              </Txt>
            </Card>
          ) : (
            <Card>
              <View style={{ alignItems: 'center', paddingVertical: 24, gap: 8 }}>
                <Feather name="check-square" size={26} color={colors.accentBrassSoft} />
                <Txt size={13.5} weight="semibold" color={colors.textMuted} align="center">
                  لا توجد اختبارات بعد
                </Txt>
                <Txt size={12} color={colors.textGhost} align="center">
                  أنشئ أول اختبار وعلّقه على قسم أو عنصر داخلي.
                </Txt>
              </View>
            </Card>
          )
        }
      />

      <ConfirmDialog
        visible={!!pendingDelete}
        title="حذف الاختبار"
        message={`سيتم حذف «${pendingDelete?.title ?? ''}» مع أسئلته ونتائج الطلاب المرتبطة به.`}
        confirmLabel="حذف"
        pending={deleteQuiz.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteQuiz.mutate(pendingDelete.id, { onSettled: () => setPendingDelete(null) });
        }}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        visible={!!pendingPublish}
        destructive={false}
        title="نشر الاختبار؟"
        message={`«نشر وإرسال إشعار» يرسل إشعارًا إلى جميع الدارسين بأن اختبار «${pendingPublish?.title ?? ''}» متاح الآن. «نشر بدون إشعار» يُظهره في صفحته دون أي إشعار.`}
        confirmLabel="نشر وإرسال إشعار"
        cancelLabel="تراجع"
        secondaryLabel="نشر بدون إشعار"
        pending={setStatus.isPending}
        onConfirm={() => publish(true)}
        onSecondary={() => publish(false)}
        onCancel={() => setPendingPublish(null)}
      />

      <ConfirmDialog
        visible={!!pendingUnpublish}
        title="إلغاء نشر الاختبار؟"
        message={`سيتحوّل «${pendingUnpublish?.title ?? ''}» إلى مسودة ويختفي عن جميع الدارسين حتى يُنشر من جديد.`}
        confirmLabel="إلغاء النشر"
        cancelLabel="تراجع"
        pending={setStatus.isPending}
        onConfirm={() => {
          if (!pendingUnpublish) return;
          setStatus.mutate(
            { quizId: pendingUnpublish.id, status: 'draft' },
            { onSettled: () => setPendingUnpublish(null) },
          );
        }}
        onCancel={() => setPendingUnpublish(null)}
      />

      <ConfirmDialog
        visible={!!pendingClose}
        title="إغلاق الاختبار؟"
        message={`لن يستطيع أي دارس بدء «${pendingClose?.title ?? ''}» حتى يُفتح من جديد. يبقى منشورًا ويبقى ما سُلِّم من إجابات.`}
        confirmLabel="إغلاق الاختبار"
        cancelLabel="تراجع"
        pending={setAvailability.isPending}
        onConfirm={() => {
          if (!pendingClose) return;
          setAvailability.mutate(
            { quizId: pendingClose.id, mode: 'closed' },
            { onSettled: () => setPendingClose(null) },
          );
        }}
        onCancel={() => setPendingClose(null)}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 28,
  } as ViewStyle,

  headerTitle: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 260,
  } as ViewStyle,

  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  } as ViewStyle,

  titleLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  } as ViewStyle,

  rowCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 6,
  } as ViewStyle,

  actionsCompact: {
    alignSelf: 'flex-end',
  } as ViewStyle,

  gradingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.borderSand2,
  } as ViewStyle,

  gradingBtnActive: {
    borderColor: colors.accentBrassMuted,
    backgroundColor: 'rgba(176,137,79,0.08)',
  } as ViewStyle,

  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    paddingHorizontal: 18,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryTeal,
    ...shadows.button,
  } as ViewStyle,

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 60,
  } as ViewStyle,

  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  } as ViewStyle,

  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  } as ViewStyle,
});
