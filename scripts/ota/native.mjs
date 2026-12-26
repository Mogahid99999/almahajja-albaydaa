// What an update cannot change: the files that end up in the native part of a build.
//   node scripts/ota/native.mjs      prints the fingerprint of the working tree
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const NATIVE_PATHS = [
  'package.json', 'package-lock.json', 'patches', 'plugins', 'app.json', 'certs',
  ':(glob)modules/*/android/**', ':(glob)modules/*/ios/**', ':(glob)modules/*/expo-module.config.json',
];

/** One hash of those files as they are on disk, committed or not; line endings do not count. */
export function nativeFingerprint(root) {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...NATIVE_PATHS], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && existsSync(path.join(root, f)));
  const h = createHash('sha256');
  for (const f of [...new Set(files)].sort()) h.update(`${f}\0`).update(readFileSync(path.join(root, f), 'latin1').replace(/\r\n/g, '\n')).update('\0');
  return h.digest('hex');
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/ota/native.mjs')) console.log(nativeFingerprint(process.cwd()));
