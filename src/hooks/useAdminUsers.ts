import { getUserApps } from '@/api/userApps';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  banUser,
  createUser,
  deleteUser,
  getAdminCountryCounts,
  getAdminUserDetail,
  getAdminStreak,
  getAdminUserList,
  getLiveSpeaker,
  restoreStreak,
  setLiveSpeaker,
  setUserPassword,
  setUserRole,
  unbanUser,
  undoStreakRestore,
  updateUserEmail,
  updateUserGender,
  updateUserName,
  updateUserPhone,
} from '@/api/adminUsers';
import type { AppRole } from '@/api/auth';
import type { AdminUserStatus, Gender } from '@/api/types';
import { queryKeys } from '@/constants/queryKeys';

export function useAdminUsers(
  search: string,
  registeredOnly = false,
  status?: AdminUserStatus,
  country?: string,
) {
  const query = useInfiniteQuery({
    queryKey: queryKeys.adminUsers(search, registeredOnly, status, country),
    queryFn: ({ pageParam }) => getAdminUserList(search, pageParam, registeredOnly, status, country),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
    staleTime: 30_000,
  });
  return {
    ...query,
    data: query.data?.pages.flatMap((p) => p.items) ?? [],
    totalCount: query.data?.pages[0]?.totalCount ?? 0,
  };
}

/** «الطلاب حسب الدول» counts (0165). `enabled` = admin only (the RPC returns nothing to others). */
export function useAdminCountryCounts(studentsOnly: boolean, enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminCountryCounts(studentsOnly),
    queryFn: () => getAdminCountryCounts(studentsOnly),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof createUser>[0]) => createUser(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

/**
 * Ban any account by id — used by the admin Q&A screen to «block the author»
 * (full account ban, reversible via Users › تفعيل). The Edge Function rejects
 * banning your own account, so an admin can't lock themselves out here.
 */
export function useBanUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => banUser(userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

export function useAdminUserDetail(userId: string) {
  return useQuery({
    queryKey: queryKeys.adminUserDetail(userId),
    queryFn: () => getAdminUserDetail(userId),
    enabled: !!userId,
  });
}

/** The version(s) the account runs (0201). Asked again while the page is open: an update shows within seconds. */
export function useAdminUserApps(userId: string) {
  return useQuery({
    queryKey: queryKeys.adminUserApps(userId),
    queryFn: () => getUserApps(userId),
    enabled: !!userId,
    staleTime: 0,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
}

/** «متحدث دائم في البثوث» (0163): read + toggle. */
export function useAdminLiveSpeaker(userId: string) {
  const qc = useQueryClient();
  const key = queryKeys.adminUserLiveSpeaker(userId);
  const query = useQuery({ queryKey: key, queryFn: () => getLiveSpeaker(userId), enabled: !!userId });
  const toggle = useMutation({
    mutationFn: (on: boolean) => setLiveSpeaker(userId, on),
    onSuccess: (on) => qc.setQueryData(key, on),
  });
  return { query, toggle };
}

/** «إرجاع المداومة» (0198). Failing, the page is read again: what it listed has changed. */
export function useAdminStreak(userId: string) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: queryKeys.adminUserStreak(userId), queryFn: () => getAdminStreak(userId), enabled: !!userId });
  // The detail key is the start of the streak key, so this reads both again.
  const onSettled = () => {
    qc.invalidateQueries({ queryKey: queryKeys.adminUserDetail(userId) });
    qc.invalidateQueries({ queryKey: ['admin', 'users'] });
  };
  return {
    query,
    restore: useMutation({ mutationFn: (lastDay: string) => restoreStreak(userId, lastDay), onSettled }),
    undo: useMutation({ mutationFn: (id: number) => undoStreakRestore(id), onSettled }),
  };
}

/**
 * All privileged user actions in one mutation object. Every success invalidates
 * the user list + that user's detail so the derived status/role re-reads.
 */
export function useAdminUserActions(userId: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    qc.invalidateQueries({ queryKey: queryKeys.adminUserDetail(userId) });
  };

  return {
    ban: useMutation({ mutationFn: () => banUser(userId), onSuccess: invalidate }),
    unban: useMutation({ mutationFn: () => unbanUser(userId), onSuccess: invalidate }),
    setPassword: useMutation({
      mutationFn: (password: string) => setUserPassword(userId, password),
    }),
    setEmail: useMutation({
      mutationFn: (email: string) => updateUserEmail(userId, email),
      onSuccess: invalidate,
    }),
    setPhone: useMutation({
      mutationFn: (vars: { phone: string; countryCode: string }) =>
        updateUserPhone(userId, vars.phone, vars.countryCode),
      onSuccess: invalidate,
    }),
    setName: useMutation({
      mutationFn: (name: string) => updateUserName(userId, name),
      onSuccess: invalidate,
    }),
    setRole: useMutation({
      mutationFn: (role: AppRole) => setUserRole(userId, role),
      onSuccess: invalidate,
    }),
    setGender: useMutation({
      mutationFn: (gender: Gender) => updateUserGender(userId, gender),
      onSuccess: invalidate,
    }),
    // Only invalidates the LIST — the detail query for this (now-gone) user is
    // pointless to refetch; the caller navigates away on success instead.
    deleteUser: useMutation({
      mutationFn: () => deleteUser(userId),
      onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
    }),
  };
}
