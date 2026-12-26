/**
 * All Cloudflare R2 object access (upload / read / delete) — the single place
 * that talks to the r2-* Edge Functions, so admin.ts/attachments.ts/lectures.ts
 * stay thin. R2 credentials never reach the client; every call here trades the
 * caller's Supabase session for a short-lived, presigned R2 URL. Mirrors the
 * old supabase.storage.from(bucket) calls this replaces.
 */
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

export type StorageKind = 'lecture' | 'attachment' | 'broadcast' | 'answer';

/** A picked file (lecture audio or attachment) ready to upload. */
export type PickedFile = {
  uri: string;
  name: string;
  mimeType?: string | null;
};

/** Call an r2-* Edge Function; exported for mediaJobs.ts (`lecture_raw` uploads). */
export async function invokeR2<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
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
  return data as T;
}

/** Map a file extension → audio content-type (so ogg/wav land correctly). */
const AUDIO_CONTENT_TYPE: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
  flac: 'audio/flac',
};

function resolveContentType(kind: StorageKind, file: PickedFile): string {
  if (kind === 'attachment' || kind === 'broadcast') return file.mimeType ?? 'application/octet-stream';
  // 'lecture' and 'answer' are both audio — an answer is a recorded m4a, so map
  // its extension the same way (m4a → audio/mp4).
  // Prefer a known type for the extension; the picker's mimeType is sometimes
  // generic (application/octet-stream) which would break in-browser playback.
  const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
  return (
    AUDIO_CONTENT_TYPE[ext] ??
    (file.mimeType && file.mimeType.startsWith('audio/') ? file.mimeType : 'audio/mpeg')
  );
}

/** Lecture-only naming hints — the section title (R2 folder) and the admin's
 * exact lesson title (used verbatim, sanitized, as the object's file name). */
export type LectureUploadNaming = {
  folder?: string | null;
  displayName?: string | null;
};

/**
 * Upload a picked file (lecture audio or attachment) to R2 and return its
 * object key — what `lectures.audio_path` / `attachments.storage_path` store.
 * Mints a presigned PUT via r2-upload-url, then streams the bytes straight to
 * R2; the R2 secret key never reaches the client.
 */
export async function uploadToR2(
  kind: StorageKind,
  file: PickedFile,
  naming?: LectureUploadNaming,
): Promise<string> {
  const contentType = resolveContentType(kind, file);
  const { uploadUrl, key } = await invokeR2<{ uploadUrl: string; key: string }>(
    'r2-upload-url',
    {
      kind,
      fileName: file.name,
      contentType,
      folder: naming?.folder ?? undefined,
      displayName: naming?.displayName ?? undefined,
    },
  );

  if (Platform.OS === 'web') {
    // Web is a blob: uri from the picker; buffering it is fine (already in memory).
    const bytes = await fetch(file.uri).then((r) => r.arrayBuffer());
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      body: bytes,
      headers: { 'Content-Type': contentType },
    });
    if (!res.ok) throw new Error(`تعذّر رفع الملف (${res.status}).`);
    return key;
  }

  // Native: STREAM the file straight to R2 from disk rather than
  // fetch(uri).arrayBuffer() (which buffers a whole long lecture in memory and
  // can OOM). No auth header needed — the signature is embedded in the URL.
  const { uploadAsync, FileSystemUploadType } = require('expo-file-system/legacy');
  const res = await uploadAsync(uploadUrl, file.uri, {
    httpMethod: 'PUT',
    uploadType: FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': contentType },
  });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`تعذّر رفع الملف (${res.status}).`);
  }
  return key;
}

/** The server did not accept the session; it said nothing of the file. */
const refused = (e: unknown): boolean => (e as { context?: { status?: number } } | null)?.context?.status === 401;

/**
 * Resolve an object key → a short-lived (60 min) signed GET URL, gated by
 * `can_read_storage_object` (draft/published rules, migration 0063). Returns
 * null when the backend was reached and explicitly denied/errored (unknown
 * key, unpublished lecture, etc.) — callers treat that as "not available",
 * same as a failed signed-URL mint did before. A network-level failure (the
 * function was never reached at all) THROWS instead: `getLecturePlayback`'s
 * query then errors and React Query retries, rather than silently caching an
 * empty URL as if it were a valid (if absent) result for the full staleTime —
 * a transient network hiccup must not look identical to "not available" for
 * up to 45 minutes (useLecture.ts's staleTime). The same for a session the server
 * does not accept (401): kept as an empty link, it silenced every lecture for half
 * an hour on the owner's phone (2026-12-27).
 */
export async function getReadUrl(key: string): Promise<string | null> {
  const ask = () => supabase.functions.invoke('r2-read-url', { body: { key } });
  let { data, error } = await ask();
  if (refused(error)) {
    // The session was not accepted, which says nothing about the file: renew it and ask once more.
    // A session that is over is found out here too, and SessionGate brings the device a new one.
    await supabase.auth.refreshSession().catch(() => undefined);
    ({ data, error } = await ask());
    if (refused(error)) throw error;
  }
  if (error) {
    if (!(error as any).context) throw error; // no HTTP response at all — transient
    return null; // backend responded (even non-2xx) — an intentional denial
  }
  if (data?.error) return null;
  return data?.url ?? null;
}

/**
 * Upload the push-notification companion of a reminder image (web admin only):
 * a JPEG at the fixed key `<imageKey>.push.jpg` (r2-upload-url `variantOf`).
 * notify-on-publish sends it instead of the original when present.
 */
export async function uploadBroadcastPushVariant(imageKey: string, jpeg: Blob): Promise<void> {
  const { uploadUrl } = await invokeR2<{ uploadUrl: string; key: string }>('r2-upload-url', {
    kind: 'broadcast',
    fileName: 'push.jpg',
    contentType: 'image/jpeg',
    variantOf: imageKey,
  });
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    body: jpeg,
    headers: { 'Content-Type': 'image/jpeg' },
  });
  if (!res.ok) throw new Error(`تعذّر رفع الملف (${res.status}).`);
}

/** Best-effort delete of an R2 object (mirrors the old storage.remove([path])). */
export async function deleteFromR2(key: string): Promise<void> {
  try {
    await invokeR2('r2-delete', { key });
  } catch {
    // best-effort — the owning DB row is already gone by the time this runs
  }
}
