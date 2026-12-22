import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminDeletePopup,
  adminListPopups,
  adminSavePopup,
  popupImageUrl,
  uploadPopupImage,
  type PopupInput,
} from '@/api/popups';
import type { PickedFile } from '@/api/storage';

const KEY = ['admin', 'popups'] as const;

export function useAdminPopups() {
  return useQuery({ queryKey: KEY, queryFn: adminListPopups, staleTime: 30_000 });
}

export function useSavePopup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PopupInput) => adminSavePopup(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeletePopup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminDeletePopup(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUploadPopupImage() {
  return useMutation({ mutationFn: (file: PickedFile) => uploadPopupImage(file) });
}

export function usePopupImageUrl(key: string | null) {
  return useQuery({
    queryKey: ['popup-image', key],
    queryFn: () => (key ? popupImageUrl(key) : null),
    enabled: !!key,
    staleTime: 30 * 60_000,
  });
}
