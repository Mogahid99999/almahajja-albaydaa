/**
 * Where recordings lie: inside the app first, then in the student's own folder,
 * beside the downloaded lectures, if they chose one. They go nowhere else: there
 * is no code here, or anywhere in the module, that sends one.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { StorageAccessFramework } from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import { ensurePublicAppFolder, ensurePublicRoot, ensurePublicSectionDir, RECORDINGS_FOLDER, safDisplayName, writePublicFile } from '@/lib/publicFolder';
import { usePublicStorageStore } from '@/stores/publicStorageStore';

const inApp = () => new Directory(Paths.document, 'hifz-recordings');
export const isPublic = (uri: string): boolean => uri.startsWith('content:');

/** The folder was chosen, and can still be reached. Never asks. */
export async function folderReady(): Promise<boolean> {
  const { rootUri } = usePublicStorageStore.getState();
  if (Platform.OS !== 'android' || !rootUri) return false;
  return StorageAccessFramework.readDirectoryAsync(rootUri).then(() => true, () => false);
}
/** Asks for the folder if it must. */
export const chooseFolder = (): Promise<string> => ensurePublicRoot();

export function exists(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}
export function sizeOf(uri: string): number {
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}
export function remove(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    /* Already gone. */
  }
}
/** Out of the recorder's place, under its own name. */
export async function keepInApp(uri: string, name: string): Promise<string> {
  const dir = inApp();
  if (!dir.exists) dir.create({ intermediates: true });
  const to = new File(dir, name);
  if (to.exists) to.delete();
  const f = new File(uri);
  await f.move(to);
  return to.uri;
}
/** Into the student's folder. The one inside the app goes only when the copy is whole. */
export async function putInFolder(uri: string, name: string): Promise<string> {
  const from = new File(uri);
  const size = from.size;
  const at = await writePublicFile(`${RECORDINGS_FOLDER}/${name}`, 'rec', async (temp) => void (await from.copy(temp)));
  if (sizeOf(at) !== size) throw new Error('incomplete copy');
  remove(uri);
  return at;
}
/** The files of the folder, by name. */
export async function inFolder(): Promise<{ name: string; uri: string }[]> {
  if (!(await folderReady())) return [];
  const dir = await ensurePublicSectionDir(await ensurePublicAppFolder(await ensurePublicRoot()), RECORDINGS_FOLDER);
  return (await StorageAccessFramework.readDirectoryAsync(dir)).map((uri) => ({ uri, name: safDisplayName(uri) }));
}
