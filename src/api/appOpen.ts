/**
 * app_open (migration 0156, LOAD V24) — ONE round trip per app foreground.
 *
 * Replaces what every open used to fire separately: touch_last_opened, the
 * GoTrue /user ban check, notification_prefs, the resumable-lesson probe, the
 * inbox list, every cached buddy query and get_live_now. The server still sends
 * the old update-gate config (app 1.1.7 and older read it); this app ignores it
 * (store update prompt, 2026-11-18). The caller (src/lib/appOpen.ts) refetches only what this says changed.
 */
import { USE_MOCK } from '@/config';
import { supabase } from '@/lib/supabase';

export type AppOpenBuddyCounts = { incoming: number; outgoing: number; goalInvites: number };

export type AppOpenResult = {
  /** false = the account is gone (deleted) while its JWT is still valid → sign out. */
  userExists: boolean;
  banned: boolean;
  unread: number;
  latestNotificationAt: string | null;
  buddy: AppOpenBuddyCounts;
  dailyReminder: boolean;
  hasResumable: boolean;
  /** get_live_now() payload, same shape the liveNow query caches (raw). */
  live: unknown;
  /** 0158: «الجدول الأسبوعي» version stamp — refetch get_schedule only when it moves. */
  scheduleVersion: string | null;
  /**
   * 0178: the caller's own profile as the server has it now. null = older server
   * (no key). The app patches its cached user from this, so an admin rename /
   * gender / role / email / phone edit shows up without a re-login.
   */
  profile: AppOpenProfile | null;
  /** 0187: the memorization module's rollout flags for this caller. null = older server. */
  hifz: AppOpenHifz | null;
};

export type AppOpenHifz = {
  enabled: boolean;
  social: boolean;
  pair: boolean;
  /** 0188: the number of the student's last change on the server; absent until there is one. */
  rev?: number;
};

export type AppOpenProfile = {
  displayName: string | null;
  gender: string | null;
  role: string | null;
  email: string | null;
  phone: string | null;
};

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Shape-check the RPC's jsonb (never trust a server payload blindly). */
export function parseAppOpen(raw: unknown): AppOpenResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.user_exists !== true) {
    return {
      userExists: false,
      banned: false,
      unread: 0,
      latestNotificationAt: null,
      buddy: { incoming: 0, outgoing: 0, goalInvites: 0 },
      dailyReminder: false,
      hasResumable: false,
      live: null,
      scheduleVersion: null,
      profile: null,
      hifz: null,
    };
  }
  const b = (r.buddy ?? {}) as Record<string, unknown>;
  return {
    userExists: true,
    banned: r.banned === true,
    unread: num(r.unread),
    latestNotificationAt: str(r.latest_notification_at),
    buddy: { incoming: num(b.incoming), outgoing: num(b.outgoing), goalInvites: num(b.goal_invites) },
    dailyReminder: r.daily_reminder === true,
    hasResumable: r.has_resumable === true,
    live: r.live ?? null,
    scheduleVersion: str(r.schedule_version),
    profile: parseProfile(r.profile),
    hifz: parseHifz(r.hifz),
  };
}

function parseHifz(raw: unknown): AppOpenHifz | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const h = raw as Record<string, unknown>;
  const enabled = h.enabled === true;
  return { enabled, social: enabled && h.social === true, pair: enabled && h.pair === true, ...(typeof h.rev === 'number' ? { rev: h.rev } : {}) };
}

function parseProfile(raw: unknown): AppOpenProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  return {
    displayName: str(p.display_name),
    gender: str(p.gender),
    role: str(p.role),
    email: str(p.email),
    phone: str(p.phone),
  };
}

/** Throws on a transport/server error — the caller treats that as "skip this round". */
export async function appOpen(): Promise<AppOpenResult | null> {
  if (USE_MOCK) return null;
  const { data, error } = await supabase.rpc('app_open');
  if (error) throw error;
  return parseAppOpen(data);
}
