/** The admin page of the live recitations: the coordinator's state, through our server. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { pairAdmin, type PairAdmin, type PairSettings } from '@/api/hifzPair';

const KEY = ['admin', 'hifz-pair'] as const;
export const usePairAdmin = () => useQuery({ queryKey: KEY, queryFn: () => pairAdmin({ op: 'get' }), refetchInterval: 15_000 });
export function usePairAdminChange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { set: Partial<PairSettings> } | { reason: string }) => pairAdmin('set' in x ? { op: 'set', set: x.set } : { op: 'kill', reason: x.reason }),
    onSuccess: (r: PairAdmin) => {
      if (r.view) qc.setQueryData(KEY, r);
      else void qc.invalidateQueries({ queryKey: KEY });
    },
  });
}
