/**
 * Admin popups «النوافذ المنبثقة» (migration 0194): an admin-made window with
 * text, an optional image, an optional video link and up to three buttons.
 * Every person sees each one once, until they close it or press a button.
 */
import { Platform } from 'react-native';

import { USE_MOCK } from '@/config';
import { supabase } from '@/lib/supabase';

import { deleteFromR2, getReadUrl, uploadToR2, type PickedFile } from './storage';

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown as T;
}

export type PopupButton = { label: string; url: string };

export type Popup = {
  id: string;
  title: string;
  body: string | null;
  imagePath: string | null;
  videoUrl: string | null;
  buttons: PopupButton[];
};

export type PopupAudience = 'all' | 'registered' | 'guests';
export type PopupPlatform = 'all' | 'android' | 'ios';

export type AdminPopup = Popup & {
  audience: PopupAudience;
  platform: PopupPlatform;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
  createdAt: string;
  seen: number;
  closed: number;
  pressed: number[];
};

export type PopupInput = {
  id?: string;
  title: string;
  body: string | null;
  imagePath: string | null;
  videoUrl: string | null;
  buttons: PopupButton[];
  audience: PopupAudience;
  platform: PopupPlatform;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
};

type Row = {
  id: string;
  title: string;
  body: string | null;
  image_path: string | null;
  video_url: string | null;
  buttons: PopupButton[] | null;
};

function toPopup(r: Row): Popup {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    imagePath: r.image_path,
    videoUrl: r.video_url,
    buttons: Array.isArray(r.buttons) ? r.buttons : [],
  };
}

/** The next popup this person has not answered, or null. */
export async function fetchNextPopup(): Promise<Popup | null> {
  if (USE_MOCK) return null;
  const platform = Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : null;
  const row = await call<Row | null>('popup_next', { p_platform: platform });
  return row ? toPopup(row) : null;
}

/** 0 = closed, 1..3 = the button pressed. */
export async function sendPopupDone(id: string, action: number): Promise<void> {
  if (USE_MOCK) return;
  await call('popup_done', { p_id: id, p_action: action });
}

export function popupImageUrl(key: string): Promise<string | null> {
  return getReadUrl(key);
}

export async function adminListPopups(): Promise<AdminPopup[]> {
  if (USE_MOCK) return [];
  const rows = await call<
    (Row & {
      audience: PopupAudience;
      platform: PopupPlatform;
      starts_at: string;
      ends_at: string | null;
      active: boolean;
      created_at: string;
      seen: number;
      closed: number;
      pressed: number[] | null;
    })[]
  >('admin_popups');
  return (rows ?? []).map((r) => ({
    ...toPopup(r),
    audience: r.audience,
    platform: r.platform,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    active: r.active,
    createdAt: r.created_at,
    seen: Number(r.seen ?? 0),
    closed: Number(r.closed ?? 0),
    pressed: (r.pressed ?? []).map(Number),
  }));
}

export async function adminSavePopup(input: PopupInput): Promise<string> {
  if (USE_MOCK) return 'mock-popup';
  return call<string>('admin_popup_save', {
    p: {
      id: input.id ?? null,
      title: input.title,
      body: input.body,
      image_path: input.imagePath,
      video_url: input.videoUrl,
      buttons: input.buttons,
      audience: input.audience,
      platform: input.platform,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      active: input.active,
    },
  });
}

export async function adminDeletePopup(id: string): Promise<void> {
  if (USE_MOCK) return;
  const image = await call<string | null>('admin_popup_delete', { p_id: id });
  if (image) await deleteFromR2(image).catch(() => {});
}

/** Popup images ride the reminder image upload (broadcasts/…); 0194 opens them for reading. */
export async function uploadPopupImage(file: PickedFile): Promise<string> {
  if (USE_MOCK) return 'mock-popup-image';
  return uploadToR2('broadcast', file);
}

/** A YouTube link's id, for its thumbnail; null for any other link. */
export function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
}

/** Only https links or an in-app «/…» route are accepted (same rule as the server). */
export function buttonUrlOk(url: string): boolean {
  return /^https:\/\/\S+$/i.test(url) || /^\/([^/\s]\S*)?$/.test(url);
}
