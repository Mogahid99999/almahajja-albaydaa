// Signed notes between the three parts of a live recitation between companions
// (TRD 11.2): the edge functions, the coordinator on our VPS, and the phones
// that carry them. One secret per environment; the kind is part of the
// signature, so a ticket never passes for a receipt. Plain Web Crypto: the same
// file runs in Deno and, copied by `npm run sync-shared`, in Node.

/** ticket: edge → phone → coordinator · resume: coordinator → phone → coordinator ·
 *  receipt: coordinator → phone → edge · edge: edge → coordinator · back: coordinator → edge */
export type SealKind = "ticket" | "resume" | "receipt" | "edge" | "back";

/** Who the holder is (u) in which request (id) between whom (a asked, b was asked). */
export interface Ticket {
  id: string;
  a: string;
  b: string;
  u: string;
}

/** What the coordinator vouches for: when it began and ended (seconds), and how long both were there. */
export interface Receipt {
  id: string;
  a: string;
  b: string;
  from: number;
  to: number;
  sec: number;
  why: string;
}

const enc = new TextEncoder();
const importKey = (secret: string) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const keys = new Map<string, ReturnType<typeof importKey>>();

const key = (secret: string): ReturnType<typeof importKey> => {
  if (secret.length < 32) throw new Error("pair secret too short");
  let k = keys.get(secret);
  if (!k) keys.set(secret, (k = importKey(secret)));
  return k;
};

const b64 = (b: Uint8Array): string => {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const un64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function seal(secret: string, kind: SealKind, body: object, ttlSec: number, now = Date.now()): Promise<string> {
  const p = b64(enc.encode(JSON.stringify({ ...body, exp: Math.floor(now / 1000) + ttlSec })));
  const sig = await crypto.subtle.sign("HMAC", await key(secret), enc.encode(`${kind}.${p}`));
  return `${p}.${b64(new Uint8Array(sig))}`;
}

/** The body, or null: forged, of another kind, expired, or not a note at all. */
export async function unseal<T>(secret: string, kind: SealKind, note: unknown, now = Date.now()): Promise<T | null> {
  if (typeof note !== "string" || note.length > 8192) return null;
  const [p, s, more] = note.split(".");
  if (!p || !s || more !== undefined) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await key(secret), un64(s), enc.encode(`${kind}.${p}`)))) return null;
    const body = JSON.parse(new TextDecoder().decode(un64(p))) as T & { exp?: unknown };
    return typeof body.exp === "number" && body.exp * 1000 > now ? body : null;
  } catch {
    return null;
  }
}
