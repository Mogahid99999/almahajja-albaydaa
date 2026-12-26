/**
 * «المداومة» on a user's page (0198): a broken run brought back, and a restore undone. The days in
 * between are excused, never counted; the server decides what can come back and what it will be.
 */
import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { AdminStreak } from '@/api/adminUsers';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useAdminStreak } from '@/hooks/useAdminUsers';
import { arDate, arDayCount } from '@/lib/format';

const days = (n: number) => (n === 0 ? 'لا أيام' : arDayCount(n));
/** A bare day at noon: the same date whatever the admin's time zone. */
const day = (d: string) => arDate(`${d}T12:00:00`);

type Pending = { kind: 'restore'; run: AdminStreak['broken'][number] } | { kind: 'undo'; id: number; before: number };

export function StreakRestore({ userId, onDone, onError }: {
  userId: string;
  onDone: (msg: string) => void;
  onError: (e: unknown) => void;
}) {
  const { query, restore, undo } = useAdminStreak(userId);
  const [pending, setPending] = useState<Pending | null>(null);
  const busy = restore.isPending || undo.isPending;
  const data = query.data;

  const confirm = () => {
    if (!pending) return;
    const after = {
      onSuccess: (n: number) => onDone(`${pending.kind === 'restore' ? 'أُرجعت المداومة' : 'أُلغي الإرجاع'}، وهي الآن: ${days(n)}`),
      onError,
      onSettled: () => setPending(null),
    };
    if (pending.kind === 'restore') restore.mutate(pending.run.lastDay, after);
    else undo.mutate(pending.id, after);
  };

  return (
    <View style={{ gap: 12 }}>
      {!data ? (
        <Txt size={13} color={colors.textMuted}>{query.isError ? 'تعذّر تحميل المداومة' : 'جارٍ التحميل…'}</Txt>
      ) : (
        <>
          <Txt size={14} weight="semibold" color={colors.textInk}>{`المداومة الآن: ${days(data.current)}`}</Txt>
          {data.broken.length === 0 ? (
            <Txt size={12} color={colors.textMuted}>لا مداومة منقطعة في آخر ٩٠ يوماً.</Txt>
          ) : (
            data.broken.map((r) => (
              <Row key={r.lastDay} title={`انقطعت بعد ${days(r.days)}`} note={`من ${day(r.firstDay)} إلى ${day(r.lastDay)}`}
                action="إرجاع" icon="rotate-ccw" disabled={busy} onPress={() => setPending({ kind: 'restore', run: r })} />
            ))
          )}
          {data.restores.map((s) => {
            const title = `أُرجعت إلى ${days(s.after)}`;
            const note = [arDate(s.at), s.by, s.undone ? 'أُلغي' : null].filter(Boolean).join(' · ');
            return s.undone ? (
              <Row key={s.id} title={title} note={note} />
            ) : (
              <Row key={s.id} title={title} note={note} action="إلغاء الإرجاع" icon="x" disabled={busy}
                onPress={() => setPending({ kind: 'undo', id: s.id, before: s.before })} />
            );
          })}
        </>
      )}

      <ConfirmDialog
        visible={!!pending}
        title={pending?.kind === 'undo' ? 'إلغاء الإرجاع' : 'إرجاع المداومة'}
        message={
          pending?.kind === 'restore'
            ? `ستصبح مداومته ${days(pending.run.after)}. أيام الانقطاع لا تُحسب له، وعليه أن يواصل اليوم أو غداً حتى لا تنقطع.`
            : 'تعود المداومة منقطعة كما كانت قبل الإرجاع، ويبقى ما أنجزه بعده.'
        }
        confirmLabel={pending?.kind === 'undo' ? 'إلغاء الإرجاع' : 'إرجاع'}
        cancelLabel="رجوع"
        destructive={pending?.kind === 'undo'}
        pending={busy}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </View>
  );
}

function Row({ title, note, action, icon, disabled, onPress }: {
  title: string;
  note: string;
  action?: string;
  icon?: 'rotate-ccw' | 'x';
  disabled?: boolean;
  onPress?: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.input, backgroundColor: colors.surfaceInset }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt size={13} weight="semibold" color={colors.textInk}>{title}</Txt>
        <Txt size={11} color={colors.textMuted}>{note}</Txt>
      </View>
      {action ? (
        <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: radius.input, backgroundColor: icon === 'x' ? 'transparent' : colors.primaryTeal, opacity: disabled ? 0.5 : 1 }}>
          <Feather name={icon ?? 'rotate-ccw'} size={14} color={icon === 'x' ? colors.stateDanger : colors.onTealPrimary} />
          <Txt size={12} weight="semibold" color={icon === 'x' ? colors.stateDanger : colors.onTealPrimary}>{action}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}
