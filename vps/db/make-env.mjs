// Build vps/db/stack/.env (gitignored) for our self-hosted Supabase from the
// repo's .env. Keeps the app's CURRENT keys valid on our server:
//  - JWT_SECRET = hosted project's Legacy JWT secret → the anon key built into
//    the app (HS256) still verifies; our GoTrue signs new tokens with it.
//  - JWT_JWKS = hosted project's public ES256 keys + the legacy secret → tokens
//    issued by Supabase before the cut-over (≤6 h) still verify in PostgREST.
//  - publishable / secret keys = the hosted ones (Kong maps them).
// Usage: node vps/db/make-env.mjs <public-url> [site-url]   e.g. https://api.almahajja.app
// Prints only key NAMES. Existing stack/.env values for POSTGRES_PASSWORD etc.
// are kept, so re-running never changes the DB password.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..');
const rd = (f) => fs.existsSync(f) ? Object.fromEntries(fs.readFileSync(f, 'utf8').split(/\r?\n/)
  .map((l) => l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)).filter(Boolean)
  .map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, '')])) : {};
const P = rd(path.join(root, '.env'));
const stackDir = path.join(root, 'vps/db/stack');
const OLD = rd(path.join(stackDir, '.env'));
const publicUrl = process.argv[2] || 'http://localhost:8000';
const siteUrl = process.argv[3] || 'https://almahajja.app';

const need = (k) => { if (!P[k]) throw new Error('missing in .env: ' + k); return P[k]; };
const secret = need('SUPABASE_LEGACY_JWT_SECRET');
const anon = need('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const b64u = (b) => Buffer.from(b).toString('base64url');
const rand = (n) => crypto.randomBytes(n).toString('hex');

// the shipped anon key must verify with the legacy secret, else stop
const [h, p, s] = anon.split('.');
if (crypto.createHmac('sha256', secret).update(h + '.' + p).digest('base64url') !== s)
  throw new Error('anon key does not verify with SUPABASE_LEGACY_JWT_SECRET');
const anonClaims = JSON.parse(Buffer.from(p, 'base64url'));

const sign = (claims) => {
  const hh = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const pp = b64u(JSON.stringify(claims));
  return hh + '.' + pp + '.' + crypto.createHmac('sha256', secret).update(hh + '.' + pp).digest('base64url');
};
const service = OLD.SERVICE_ROLE_KEY || sign({ ...anonClaims, role: 'service_role', iat: Math.floor(Date.now() / 1000) });

const ref = new URL(need('EXPO_PUBLIC_SUPABASE_URL')).host.split('.')[0];
const jw = await (await fetch(`https://${ref}.supabase.co/auth/v1/.well-known/jwks.json`)).json();
const pub = (jw.keys || []).map(({ d, ...k }) => k); // never a private part
const jwks = JSON.stringify({ keys: [...pub, { kty: 'oct', k: b64u(secret), alg: 'HS256', kid: 'legacy-hs256' }] });

const v = {
  POSTGRES_PASSWORD: OLD.POSTGRES_PASSWORD || rand(24),
  JWT_SECRET: secret,
  ANON_KEY: anon,
  SERVICE_ROLE_KEY: service,
  SUPABASE_PUBLISHABLE_KEY: P.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '',
  SUPABASE_SECRET_KEY: P.SUPABASE_SECRET_KEY || '',
  // Auth (GoTrue) key set: signs new tokens HS256 with the legacy secret (the app's anon key
  // and the restored push_config JWT use it) and still verifies tokens hosted signed ES256
  // before cut-over, with the public key only.
  // The gateway turns sb_publishable_/sb_secret_ keys (certs service uses sb_secret_) into these JWTs.
  ANON_KEY_ASYMMETRIC: P.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  SERVICE_ROLE_KEY_ASYMMETRIC: service,
  JWT_KEYS: JSON.stringify([{ kty: 'oct', k: b64u(secret), alg: 'HS256', kid: 'legacy-hs256', key_ops: ['sign', 'verify'] }, ...pub.map((k) => ({ ...k, key_ops: ['verify'] }))]),
  JWT_JWKS: jwks,
  DASHBOARD_USERNAME: 'admin',
  DASHBOARD_PASSWORD: OLD.DASHBOARD_PASSWORD || rand(16),
  SECRET_KEY_BASE: OLD.SECRET_KEY_BASE || rand(32),
  REALTIME_DB_ENC_KEY: OLD.REALTIME_DB_ENC_KEY || rand(8),
  VAULT_ENC_KEY: OLD.VAULT_ENC_KEY || rand(16),
  PG_META_CRYPTO_KEY: OLD.PG_META_CRYPTO_KEY || rand(16),
  LOGFLARE_PUBLIC_ACCESS_TOKEN: OLD.LOGFLARE_PUBLIC_ACCESS_TOKEN || rand(16),
  LOGFLARE_PRIVATE_ACCESS_TOKEN: OLD.LOGFLARE_PRIVATE_ACCESS_TOKEN || rand(16),
  API_GW_HTTP_PORT: '127.0.0.1:8000', // gateway reachable only from this host (Caddy in front); Docker ports bypass ufw
  SUPABASE_PUBLIC_URL: publicUrl,
  API_EXTERNAL_URL: publicUrl,
  SITE_URL: siteUrl,
  JWT_EXPIRY: '21600',
  ENABLE_ANONYMOUS_USERS: 'true',
  ENABLE_PHONE_SIGNUP: 'true',
  ENABLE_EMAIL_SIGNUP: 'true',
  ENABLE_EMAIL_AUTOCONFIRM: 'true', // hosted: mailer_autoconfirm
  ENABLE_PHONE_AUTOCONFIRM: 'true', // hosted: sms_autoconfirm (no SMS provider needed)
  SMTP_SENDER_NAME: 'المحجة البيضاء',
  PGRST_DB_MAX_ROWS: '1000',
  FUNCTIONS_VERIFY_JWT: 'true', // as on hosted; exemptions: FUNCTIONS_NO_VERIFY in compose
  SMTP_HOST: 'smtp.resend.com',
  SMTP_PORT: '465',
  SMTP_USER: 'resend',
  SMTP_PASS: P.RESEND_API_KEY || OLD.SMTP_PASS || '',
  SMTP_ADMIN_EMAIL: 'no-reply@almahajja.app', // hosted smtp_admin_email
  // hosted uri_allow_list (deep links riwaqalilm://… + the site), from the exported auth config
  ADDITIONAL_REDIRECT_URLS: JSON.parse(fs.readFileSync(path.join(stackDir, 'volumes/templates/auth-config.json'), 'utf8')).settings.uri_allow_list,
};

// start from upstream .env.example so every other knob has its default
let out = fs.readFileSync(path.join(stackDir, '.env.example'), 'utf8');
for (const [k, val] of Object.entries(v)) {
  const line = `${k}=${val.includes(' ') || val.includes('{') ? `'${val}'` : val}`;
  out = new RegExp(`^${k}=.*$`, 'm').test(out) ? out.replace(new RegExp(`^${k}=.*$`, 'm'), () => line) : out + '\n' + line;
}
fs.writeFileSync(path.join(stackDir, '.env'), out);
// edge-function secrets → stack/functions.env (env_file of the functions service)
const FN = ['R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','R2_ENDPOINT','R2_BUCKET','RESEND_API_KEY','LIVEKIT_URL','LIVEKIT_API_KEY','LIVEKIT_API_SECRET','LIVEKIT_ROOM_PREFIX','PAIR_COORDINATOR_URL','PAIR_SECRET','CERT_FILES_BASE','CERT_FILES_SECRET'];
const OLDF = rd(path.join(stackDir, 'functions.env'));
const missing = FN.filter((k) => !(P[k] || OLDF[k]));
fs.writeFileSync(path.join(stackDir, 'functions.env'), FN.map((k) => `${k}=${P[k] || OLDF[k] || ''}`).join('\n') + '\n');
console.log('functions.env missing:', missing.join(' ') || 'none');
console.log('wrote stack/.env:', Object.keys(v).join(' '), '| jwks keys:', pub.length + 1);
