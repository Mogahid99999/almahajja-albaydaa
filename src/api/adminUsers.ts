/**
 * إدارة المستخدمين (Feature 4).
 *
 * READS go through admin-only SECURITY DEFINER RPCs (admin_user_list /
 * admin_user_detail, migration 0025) that may read auth.users.
 *
 * MUTATIONS that need the service role (ban/unban, set password with no old,
 * edit email/name, change role) go through the `admin-users` Edge Function
 * (verify_jwt=true; confirms the caller is admin inside). The service-role key
 * never ships in the client bundle.
 */
import { USE_MOCK } from '@/config';
import { supabase } from '@/lib/supabase';
import type { AppRole } from './auth';
import type { AdminUserDetail, AdminUserRow, AdminUserStatus, Gender } from './types';

function mapRow(r: any): AdminUserRow {
  return {
    id: r.id,
    displayName: r.display_name ?? null,
    email: r.email ?? null,
    phone: r.phone ?? null,
    gender: r.gender ?? null,
    role: (r.role ?? 'student') as AppRole,
    createdAt: r.created_at,
    lastOpenedAt: r.last_opened_at ?? null,
    lastSignInAt: r.last_sign_in_at ?? null,
    bannedUntil: r.banned_until ?? null,
    status: r.status,
    isAnonymous: !!r.is_anonymous,
    completedLectures: Number(r.completed_lectures ?? 0),
    passedQuizzes: Number(r.passed_quizzes ?? 0),
    currentStreak: r.current_streak ?? 0,
    weeklyGoalTarget: r.weekly_goal_target ?? null,
    weeklyGoalMetric: r.weekly_goal_metric ?? null,
  };
}

export type AdminUserPage = {
  items: AdminUserRow[];
  /** Offset for the next page, or null when this was the last page. */
  nextOffset: number | null;
  /** Total rows matching the current search/filter, server-computed (not just this page). */
  totalCount: number;
};

const ADMIN_USERS_PAGE_SIZE = 50;

/**
 * One page of the users list (P3 perf plan — was a flat 300-row fetch).
 * `registeredOnly`/`status` are pushed into the RPC's WHERE clause (migration
 * 0074) so pagination and the count walk the full matching set, not just
 * whatever pages happen to be loaded client-side.
 */
export async function getAdminUserList(
  search: string | undefined,
  offset = 0,
  registeredOnly = false,
  status?: AdminUserStatus,
  country?: string,
): Promise<AdminUserPage> {
  if (USE_MOCK) return { items: [], nextOffset: null, totalCount: 0 };
  const { data, error } = await supabase.rpc('admin_user_list', {
    p_search: search && search.trim() ? search.trim() : undefined,
    p_limit: ADMIN_USERS_PAGE_SIZE,
    p_offset: offset,
    p_registered_only: registeredOnly,
    p_status: status ?? undefined,
    p_country: country || undefined,
  });
  if (error) throw error;
  // `total_count` is added by migration 0074; cast until database.generated.ts
  // is regenerated against the live schema.
  const rows = (data ?? []) as unknown as (Record<string, any> & { total_count?: number })[];
  const items = rows.map(mapRow);
  const nextOffset = items.length === ADMIN_USERS_PAGE_SIZE ? offset + ADMIN_USERS_PAGE_SIZE : null;
  const totalCount = rows[0]?.total_count ? Number(rows[0].total_count) : items.length;
  return { items, nextOffset, totalCount };
}

export type AdminCountryCount = { country: string; users: number };

/**
 * Registered accounts per country, largest first (migration 0165). The country is the calling
 * code at the start of the stored phone (public.phone_country; 'ZZ' = unrecognisable code);
 * accounts without a phone are not counted. Aggregated in the database — never client-side.
 */
export async function getAdminCountryCounts(studentsOnly: boolean): Promise<AdminCountryCount[]> {
  if (USE_MOCK) return [];
  const { data, error } = await supabase.rpc('admin_country_counts', { p_students_only: studentsOnly });
  if (error) throw error;
  return ((data ?? []) as { country: string | null; users: number | string }[])
    .filter((r) => !!r.country)
    .map((r) => ({ country: String(r.country), users: Number(r.users) }));
}

export async function getAdminUserDetail(userId: string): Promise<AdminUserDetail> {
  const { data, error } = await supabase.rpc('admin_user_detail', { p_user_id: userId });
  if (error) throw error;
  const d = (data ?? {}) as Record<string, any>;
  const p = d.profile ?? {};
  return {
    profile: {
      id: p.id,
      displayName: p.display_name ?? null,
      email: p.email ?? null,
      phone: p.phone ?? null,
      gender: p.gender ?? null,
      role: (p.role ?? 'student') as AppRole,
      createdAt: p.created_at,
      lastOpenedAt: p.last_opened_at ?? null,
      lastSignInAt: p.last_sign_in_at ?? null,
      bannedUntil: p.banned_until ?? null,
      status: p.status,
      currentStreak: p.current_streak ?? 0,
      weeklyGoalTarget: p.weekly_goal_target ?? null,
      weeklyGoalMetric: p.weekly_goal_metric ?? null,
    },
    totals: {
      completedLectures: d.totals?.completed_lectures ?? 0,
      inProgressLectures: d.totals?.in_progress_lectures ?? 0,
      passedQuizzes: d.totals?.passed_quizzes ?? 0,
    },
    progress: (d.progress ?? []).map((r: any) => ({
      lectureId: r.lecture_id,
      lectureTitle: r.lecture_title,
      sectionTitle: r.section_title ?? null,
      completed: !!r.completed,
      positionSec: r.position_sec ?? 0,
      durationSec: r.duration_sec ?? null,
      updatedAt: r.updated_at,
    })),
    quizResults: (d.quiz_results ?? []).map((r: any) => ({
      quizTitle: r.quiz_title,
      score: r.score ?? null,
      passed: r.passed ?? null,
      attemptNo: r.attempt_no ?? 1,
      submittedAt: r.submitted_at ?? null,
    })),
  };
}

// ─── «متحدث دائم في البثوث» (0163, admin-only RPCs) ─────────────────────────

export async function getLiveSpeaker(userId: string): Promise<boolean> {
  if (USE_MOCK) return false;
  const { data, error } = await supabase.rpc('admin_get_live_speaker' as never, { p_user: userId } as never);
  if (error) throw error;
  return data === true;
}

export async function setLiveSpeaker(userId: string, on: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc(
    'admin_set_live_speaker' as never,
    { p_user: userId, p_on: on } as never,
  );
  if (error) {
    if (error.message?.includes('guest_cannot_speak')) throw new Error('حساب الضيف لا يمكنه التحدث في البث.');
    throw error;
  }
  return data === true;
}

// ─── إرجاع المداومة (0198, admin-only RPCs) ──────────────────────────────────

export type AdminStreak = {
  current: number;
  /** Broken runs of the last 90 days; `after` = the streak if that run is brought back. */
  broken: { firstDay: string; lastDay: string; days: number; after: number }[];
  restores: { id: number; at: string; by: string | null; before: number; after: number; undone: boolean }[];
};

export async function getAdminStreak(userId: string): Promise<AdminStreak> {
  if (USE_MOCK) return { current: 0, broken: [], restores: [] };
  const { data, error } = await supabase.rpc('admin_user_streak' as never, { p_user: userId } as never);
  if (error) throw error;
  const d = data as unknown as {
    current: number;
    broken: { first_day: string; last_day: string; days: number; after: number }[];
    restores: AdminStreak['restores'];
  };
  return {
    current: d.current,
    broken: d.broken.map((r) => ({ firstDay: r.first_day, lastDay: r.last_day, days: r.days, after: r.after })),
    restores: d.restores,
  };
}

/** Both return the streak as it is afterwards. */
export async function restoreStreak(userId: string, lastDay: string): Promise<number> {
  const { data, error } = await supabase.rpc('admin_restore_streak' as never, { p_user: userId, p_last_day: lastDay } as never);
  if (error) throw error;
  return Number(data);
}

export async function undoStreakRestore(id: number): Promise<number> {
  const { data, error } = await supabase.rpc('admin_undo_streak_restore' as never, { p_id: id } as never);
  if (error) throw error;
  return Number(data);
}

// ─── Privileged mutations via the admin-users Edge Function ───────────────────

async function invokeAdmin(body: Record<string, unknown>): Promise<any> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    // FunctionsHttpError carries the non-2xx Response in `context`; surface the
    // function's `{ error }` message rather than the generic status text.
    let msg = error.message;
    try {
      const j = await (error as any).context?.json?.();
      if (j?.error) msg = j.error;
    } catch {
      // keep the generic message
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export const createUser = (input: {
  email?: string;
  phone?: string;
  /** Dial code digits from the country picker (src/components/ui/PhoneInput.tsx); ignored if phone is empty. */
  countryCode?: string;
  password: string;
  displayName: string;
  role: AppRole;
  /** Required by the admin form for students (buddy pairing + gendered sections); staff flows may omit it. */
  gender?: Gender;
}) =>
  invokeAdmin({
    action: 'createUser',
    email: input.email ?? '',
    phone: input.phone ?? '',
    countryCode: input.countryCode,
    password: input.password,
    displayName: input.displayName,
    role: input.role,
    ...(input.gender ? { gender: input.gender } : {}),
  });

export const banUser = (userId: string) => invokeAdmin({ action: 'ban', userId });
export const unbanUser = (userId: string) => invokeAdmin({ action: 'unban', userId });
export const setUserPassword = (userId: string, password: string) =>
  invokeAdmin({ action: 'setPassword', userId, password });
export const updateUserEmail = (userId: string, email: string) =>
  invokeAdmin({ action: 'updateEmail', userId, email });
export const updateUserPhone = (userId: string, phone: string, countryCode?: string) =>
  invokeAdmin({ action: 'updatePhone', userId, phone, countryCode });
export const updateUserName = (userId: string, displayName: string) =>
  invokeAdmin({ action: 'updateProfile', userId, displayName });
export const setUserRole = (userId: string, role: AppRole) =>
  invokeAdmin({ action: 'setRole', userId, role });
export const updateUserGender = (userId: string, gender: Gender) =>
  invokeAdmin({ action: 'updateGender', userId, gender });
export const deleteUser = (userId: string) => invokeAdmin({ action: 'deleteUser', userId });
