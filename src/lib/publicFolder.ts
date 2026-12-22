/**
 * The app's PUBLIC folder on Android (Storage Access Framework), chosen once by
 * the user and shared by every feature that saves visible files: downloads
 * (src/lib/downloads.ts) and personal recitation recordings.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { StorageAccessFramework } from 'expo-file-system/legacy';

import { usePublicStorageStore } from '@/stores/publicStorageStore';

/** Matches app.json's plain (no-diacritics) display name — safe across file managers. */
export const APP_FOLDER = 'المحجة البيضاء';
/** Subfolder of personal recitation recordings; a downloads restore skips it. */
export const RECORDINGS_FOLDER = 'تسجيلات التسميع';

/**
 * Ensures the user has granted access to a public folder, requesting it via
 * the native SAF directory picker if needed. Re-prompts if a previously
 * granted tree was revoked (e.g. the user removed access in Android
 * settings). Resets cached app/section folder URIs on any new grant, since
 * they belonged to the old tree.
 */
export async function ensurePublicRoot(): Promise<string> {
  const store = usePublicStorageStore.getState();
  if (store.rootUri) {
    try {
      await StorageAccessFramework.readDirectoryAsync(store.rootUri);
      return store.rootUri;
    } catch {
      /* revoked or moved — fall through to re-request */
    }
  }
  const initial = StorageAccessFramework.getUriForDirectoryInRoot('Download');
  const perm = await StorageAccessFramework.requestDirectoryPermissionsAsync(initial);
  if (!perm.granted) throw new Error('لم يتم منح إذن الوصول إلى مجلد التخزين');
  store.reset();
  store.setRootUri(perm.directoryUri);
  return perm.directoryUri;
}

/**
 * Ensures the app folder «المحجة البيضاء» exists under the granted root and
 * returns its SAF URI. Three cases:
 *  1. The granted ROOT itself IS «المحجة البيضاء» (the user picked that folder in
 *     the picker) → use it directly. Creating a child «المحجة البيضاء» here would
 *     nest a second identically-named folder inside the real one and split
 *     downloads across two — the bug this guard prevents.
 *  2. Root already CONTAINS a «المحجة البيضاء» child → reuse that child.
 *  3. Neither → create «المحجة البيضاء» under the root.
 * The name check is Arabic-normalized so orthographic variants still match.
 */
export async function ensurePublicAppFolder(rootUri: string): Promise<string> {
  const store = usePublicStorageStore.getState();
  if (store.appFolderUri) {
    try {
      await StorageAccessFramework.readDirectoryAsync(store.appFolderUri);
      return store.appFolderUri;
    } catch {
      /* deleted/moved externally — re-resolve below */
    }
  }

  const target = normalizeArabic(APP_FOLDER);

  // Case 1: the user picked «المحجة البيضاء» itself as the root.
  if (normalizeArabic(safDisplayName(rootUri)) === target) {
    usePublicStorageStore.setState({ appFolderUri: rootUri, sectionDirs: {} });
    return rootUri;
  }

  // Case 2: an existing «المحجة البيضاء» child under the root — reuse it rather
  // than making a duplicate (SAF makeDirectoryAsync would create «... (1)»).
  try {
    for (const childUri of await StorageAccessFramework.readDirectoryAsync(rootUri)) {
      if (normalizeArabic(safDisplayName(childUri)) === target) {
        usePublicStorageStore.setState({ appFolderUri: childUri, sectionDirs: {} });
        return childUri;
      }
    }
  } catch {
    /* unreadable root — fall through to create */
  }

  // Case 3: create it fresh.
  const uri = await StorageAccessFramework.makeDirectoryAsync(rootUri, APP_FOLDER);
  usePublicStorageStore.setState({ appFolderUri: uri, sectionDirs: {} });
  return uri;
}

/** Ensures <appFolder>/<section> exists, reusing an existing folder of that name; returns its SAF URI. */
export async function ensurePublicSectionDir(appFolderUri: string, section: string): Promise<string> {
  const store = usePublicStorageStore.getState();
  const cached = store.sectionDirs[section];
  if (cached) {
    try {
      await StorageAccessFramework.readDirectoryAsync(cached);
      return cached;
    } catch {
      /* deleted/moved externally — re-resolve below */
    }
  }
  // Reuse an existing section folder (e.g. one a restore just relinked into)
  // rather than letting SAF create a duplicate «<section> (1)» — so a download
  // after a restore lands in the SAME folder the user already has.
  const target = normalizeArabic(section);
  try {
    for (const childUri of await StorageAccessFramework.readDirectoryAsync(appFolderUri)) {
      if (normalizeArabic(safDisplayName(childUri)) === target) {
        store.setSectionDir(section, childUri);
        return childUri;
      }
    }
  } catch {
    /* unreadable app folder — fall through to create */
  }
  const uri = await StorageAccessFramework.makeDirectoryAsync(appFolderUri, section);
  store.setSectionDir(section, uri);
  return uri;
}

/**
 * Materialize a file into the public <section>/<base.ext> SAF folder and return
 * its content:// URI. Shared by lecture AND attachment public downloads: SAF has
 * no direct URL-download API, so the file is first produced into a private temp
 * file (named as the final <base.ext>, in its own scratch folder so parallel
 * transfers can't collide), then MOVED into the SAF folder. `File.move` streams
 * the bytes natively and deletes the source (audit F-504 — a base64 round-trip
 * would materialize the whole file as a JS string, an OOM risk). After the move,
 * the File's own `uri` is the created SAF document's real content:// URI.
 *
 * `produce` fills the temp file — either downloading a URL (with progress) or
 * writing inline text (a تفريغ transcript).
 */
export async function writePublicFile(
  relativePath: string,
  tempTag: string,
  produce: (tempFile: File) => Promise<void>,
): Promise<string> {
  const section = relativePath.slice(0, relativePath.lastIndexOf('/'));
  const baseWithExt = relativePath.slice(relativePath.lastIndexOf('/') + 1);

  const rootUri = await ensurePublicRoot();
  const appFolderUri = await ensurePublicAppFolder(rootUri);
  const sectionDirUri = await ensurePublicSectionDir(appFolderUri, section);

  const safeTag = tempTag.replace(/[^a-zA-Z0-9_-]/g, '_');
  const tempDir = new Directory(Paths.cache, `dl-${safeTag}-${Date.now()}`);
  if (!tempDir.exists) tempDir.create({ intermediates: true });
  const tempFile = new File(tempDir, baseWithExt);
  try {
    await produce(tempFile);
    await tempFile.move(new Directory(sectionDirUri), { overwrite: true });
    return tempFile.uri;
  } finally {
    try {
      tempDir.delete();
    } catch {
      /* best-effort cleanup (already gone after a successful move) */
    }
  }
}

/** The display name a SAF child content:// URI ends with (URL-encoded tail after the last '/' or '%2F'). */
export function safDisplayName(uri: string): string {
  // SAF document URIs encode the document id as the last path segment, e.g.
  // …/document/primary%3ADownload%2F...%2Flesson.mp3 — the human name is the
  // final component after the last (encoded or literal) slash.
  let decoded: string;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    decoded = uri;
  }
  const afterSlash = decoded.slice(decoded.lastIndexOf('/') + 1);
  return afterSlash;
}

/** True if a SAF child URI points at a folder we can descend (vs. a file). */
export async function safIsDir(uri: string): Promise<boolean> {
  try {
    await StorageAccessFramework.readDirectoryAsync(uri);
    return true;
  } catch {
    return false;
  }
}

/**
 * Fold cosmetic Arabic orthographic variants so a match isn't lost to them:
 * alef forms (أ إ آ ٱ → ا), alef-maqsura → yaa, taa-marbuta → haa, and the
 * tatweel/diacritics are stripped. The file on disk was named from an OLDER
 * copy of the title (e.g. «المجلس الاول») while the server may now return a
 * lightly-corrected form («المجلس الأول») — without this fold the reinstall
 * restore would silently miss those files. Whitespace is collapsed and case
 * folded too. Applied ONLY to matching, never to how files are named.
 */
export function normalizeArabic(s: string): string {
  return s
    .replace(/[ً-ْـ]/g, '') // harakat + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
