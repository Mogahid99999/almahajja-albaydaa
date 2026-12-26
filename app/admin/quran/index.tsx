/**
 * «القرآن الكريم» — /admin/quran  (admin only). The mushaf and the memorization module in
 * one place: نظرة عامة · الاستخدام · الطلاب · الاختبارات · التسميع الذكي · التشغيل. The section and the
 * filters live in the address, so every number opens its details with the same period.
 */
import React from 'react';
import { View } from 'react-native';

import { AdminShell } from '@/components/admin/AdminShell';
import { Exams } from '@/components/admin/quran/Exams';
import { Filters, Pills, useQuranFilters } from '@/components/admin/quran/kit';
import { Ops } from '@/components/admin/quran/Ops';
import { Overview } from '@/components/admin/quran/Overview';
import { SmartUsage } from '@/components/admin/tasmee/SmartUsage';
import { Students } from '@/components/admin/quran/Students';
import { Usage } from '@/components/admin/quran/Usage';
import { Txt } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAdminOnly } from '@/hooks/useAdminGuard';
import { useQuranRefresh } from '@/hooks/useAdminQuran';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';

const TABS = [['overview', 'نظرة عامة'], ['usage', 'الاستخدام'], ['students', 'الطلاب'], ['exams', 'الاختبارات'], ['tasmee', 'التسميع الذكي'], ['ops', 'التشغيل']] as const;
type Tab = (typeof TABS)[number][0];

export default function QuranAdmin() {
  useAdminOnly();
  const f = useQuranFilters();
  const tab = (TABS.some(([k]) => k === f.raw.tab) ? f.raw.tab : 'overview') as Tab;
  const refresh = useQuranRefresh();
  const { refreshing, onRefresh } = usePullToRefresh([refresh]);
  return (
    <AdminShell active="quran" breadcrumb="القرآن الكريم" refreshing={refreshing} onRefresh={onRefresh}>
      <View style={{ gap: 4, marginBottom: 12 }}>
        <Txt weight="display" size={24} color={colors.textInk}>القرآن الكريم</Txt>
        <Txt size={12.5} color={colors.textMuted}>{`المصحف والحفظ معًا · ${f.label}`}</Txt>
      </View>
      <View style={{ marginBottom: 12 }}>
        <Pills items={TABS} value={tab} onPick={(t) => f.set({ tab: t, seg: undefined, page: undefined, mode: undefined })} />
      </View>
      <Filters who={tab !== 'exams' && tab !== 'ops'} platform={tab === 'overview' || tab === 'students'} />
      {tab === 'overview' ? <Overview /> : tab === 'usage' ? <Usage /> : tab === 'students' ? <Students /> : tab === 'exams' ? <Exams /> : tab === 'tasmee' ? <SmartUsage /> : <Ops />}
    </AdminShell>
  );
}
