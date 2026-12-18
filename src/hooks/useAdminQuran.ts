/** «القرآن الكريم» (admin): one query per section, fetched when it is opened. No polling. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as Q from '@/api/adminQuran';

const K = ['admin', 'quran'] as const;
const opts = { staleTime: 60_000, placeholderData: keepPreviousData } as const;

export const useQuranSummary = (on = true) => useQuery({ queryKey: [...K, 'summary'], queryFn: Q.getQuranSummary, enabled: on, staleTime: 60_000 });
export const useQuranOverview = (s: Q.QuranSpan) => useQuery({ queryKey: [...K, 'overview', s], queryFn: () => Q.getQuranOverview(s), ...opts });
export const useQuranUsage = (s: Q.QuranSpan, on = true) => useQuery({ queryKey: [...K, 'usage', s], queryFn: () => Q.getQuranUsage(s), enabled: on, ...opts });
export const useQuranExams = (s: Q.QuranSpan, mode?: string, on = true) => useQuery({ queryKey: [...K, 'exams', s, mode], queryFn: () => Q.getQuranExams(s, mode), enabled: on, ...opts });
export const useQuranSocial = (s: Q.QuranSpan, on = true) => useQuery({ queryKey: [...K, 'social', s], queryFn: () => Q.getQuranSocial(s), enabled: on, ...opts });
export const useQuranReciters = (s: Q.QuranSpan, on = true) => useQuery({ queryKey: [...K, 'reciters', s], queryFn: () => Q.getQuranReciters(s), enabled: on, ...opts });
export const useQuranOps = (s: Q.QuranSpan, on = true) => useQuery({ queryKey: [...K, 'ops', s], queryFn: () => Q.getQuranOps(s), enabled: on, ...opts });
export const useQuranContent = (on = true) => useQuery({ queryKey: [...K, 'content'], queryFn: Q.getQuranContent, enabled: on, staleTime: 60_000 });
export const useQuranStudent = (id: string | undefined, on = true) =>
  useQuery({ queryKey: [...K, 'student', id], queryFn: () => Q.getQuranStudent(id!), enabled: !!id && on, staleTime: 60_000 });
export const useQuranStudents = (s: Q.QuranSpan, q: Parameters<typeof Q.getQuranStudents>[1]) =>
  useQuery({ queryKey: [...K, 'students', s, q], queryFn: () => Q.getQuranStudents(s, q), ...opts });
export const useQuranRecords = (s: Q.QuranSpan, q: Parameters<typeof Q.getQuranRecords>[1]) =>
  useQuery({ queryKey: [...K, 'records', s, q], queryFn: () => Q.getQuranRecords(s, q), ...opts });

/** Everything of this module fetched again (the page's pull to refresh). */
export function useQuranRefresh(): () => Promise<void> {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: K });
}
export function useSetQuranContent() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: Q.setQuranContent, onSuccess: () => qc.invalidateQueries({ queryKey: [...K, 'content'] }) });
}
export function useSetQuranReciter() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: Q.setQuranReciter, onSuccess: () => qc.invalidateQueries({ queryKey: [...K, 'reciters'] }) });
}
