/** The dashboard's smart تسميع: one query per section, fetched when it is opened. No polling. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { QuranSpan } from '@/api/adminQuran';
import * as T from '@/api/tasmeeAi';

const K = ['admin', 'quran', 'tasmee'] as const;
const opts = { staleTime: 60_000, placeholderData: keepPreviousData } as const;

export const useSmartUsage = (s: QuranSpan) => useQuery({ queryKey: [...K, 'usage', s], queryFn: () => T.getTasmeeUsage(s), ...opts });
export const useSmartQuality = (s: QuranSpan) => useQuery({ queryKey: [...K, 'quality', s], queryFn: () => T.getTasmeeQuality(s), ...opts });
export const useSmartReports = (s: QuranSpan, f: T.TasmeeFilter) => useQuery({ queryKey: [...K, 'reports', s, f], queryFn: () => T.getTasmeeReports(s, f), ...opts });
export const useSmartReport = (id: number | null) => useQuery({ queryKey: [...K, 'one', id], queryFn: () => T.getTasmeeOne(id!), enabled: id !== null, staleTime: 60_000 });
export const useSmartConfig = () => useQuery({ queryKey: [...K, 'config'], queryFn: T.getTasmeeConfigs, staleTime: 15_000 });

export function useSetSmartConfig() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (p: { x: T.TasmeeConfig; from: number }) => T.setTasmeeConfig(p.x, p.from), onSettled: () => qc.invalidateQueries({ queryKey: [...K, 'config'] }) });
}
export function useMarkSmart() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (p: { id: number; state: T.ReportState; note: string | null }) => T.markTasmeeReport(p.id, p.state, p.note), onSuccess: () => qc.invalidateQueries({ queryKey: K }) });
}
