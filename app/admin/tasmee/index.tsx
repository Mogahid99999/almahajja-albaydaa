/**
 * «تحسين التسميع الذكي» — /admin/tasmee (admin only). Is the app itself wrong, where, and on
 * which phones; the complaints; and what can be changed without an update. How much it is used
 * is another thing and has its own place in «القرآن الكريم».
 */
import React from 'react';
import { View } from 'react-native';

import { AdminShell } from '@/components/admin/AdminShell';
import { Filters, Pills, useQuranFilters } from '@/components/admin/quran/kit';
import { Control } from '@/components/admin/tasmee/Control';
import { Quality } from '@/components/admin/tasmee/Quality';
import { Faults } from '@/components/admin/tasmee/Faults';
import { Reports } from '@/components/admin/tasmee/Reports';
import { Txt } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAdminOnly } from '@/hooks/useAdminGuard';
import { useQuranRefresh } from '@/hooks/useAdminQuran';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';

const TABS = [['quality', 'الدقة'], ['complaints', 'البلاغات'], ['reports', 'تقارير التسميع'], ['faults', 'الأعطال'], ['control', 'التحكم']] as const;
type Tab = (typeof TABS)[number][0];

export default function TasmeeAdmin() {
  useAdminOnly();
  const f = useQuranFilters();
  const tab = (TABS.some(([k]) => k === f.raw.tab) ? f.raw.tab : 'quality') as Tab;
  const { refreshing, onRefresh } = usePullToRefresh([useQuranRefresh()]);
  return (
    <AdminShell active="tasmee" breadcrumb="تحسين التسميع الذكي" refreshing={refreshing} onRefresh={onRefresh}>
      <View style={{ gap: 4, marginBottom: 12 }}>
        <Txt weight="display" size={24} color={colors.textInk}>تحسين التسميع الذكي</Txt>
        <Txt size={12.5} color={colors.textMuted}>أخطاء التطبيق لا أخطاء الطلاب. بلا أسماء ولا صوت.</Txt>
      </View>
      <View style={{ marginBottom: 12 }}><Pills items={TABS} value={tab} onPick={(t) => f.set({ tab: t })} /></View>
      {tab === 'control' ? null : <Filters who={false} platform={false} />}
      {tab === 'quality' ? <Quality onWord={() => f.set({ tab: 'complaints' })} /> : tab === 'control' ? <Control /> : tab === 'faults' ? <Faults /> : <Reports key={tab} complaints={tab === 'complaints'} />}
    </AdminShell>
  );
}
