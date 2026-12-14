import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getHomeQuizzes, setQuizHomePinned } from '@/api/quizzes';
import { queryKeys } from '@/constants/queryKeys';

/**
 * Quizzes the admin pinned on Home (0185). One small read, kept 5 min and
 * persisted with the rest of Home (offline-first); pull-to-refresh refetches it.
 */
export function useHomeQuizzes() {
  return useQuery({
    queryKey: queryKeys.homeQuizzes,
    queryFn: getHomeQuizzes,
    staleTime: 5 * 60 * 1000,
  });
}

/** Admin: pin / unpin a quiz on Home. */
export function useSetQuizHomePinned() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { quizId: string; pinned: boolean }) => setQuizHomePinned(v.quizId, v.pinned),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.adminQuizzes });
      void qc.invalidateQueries({ queryKey: queryKeys.homeQuizzes });
    },
  });
}
