// The stored-session key must not follow the API host: moving the API from
// <ref>.supabase.co to api.almahajja.app would otherwise rename the entry
// (sb-api-auth-token) and every phone would look signed out (vps/db/session-key-patch.mjs).
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.join(__dirname, '..', 'supabase.ts'), 'utf8');

test('the session storage key is pinned to the hosted project name', () => {
  const pinned = src.match(/storageKey: '(sb-[a-z0-9]{20}-auth-token)'/);
  expect(pinned).not.toBeNull();
  expect(src).toContain(`export const AUTH_STORAGE_KEY = '${pinned![1]}';`);
  expect(src).not.toMatch(/hostname\.split\('\.'\)\[0\]\}-auth-token/);
});
