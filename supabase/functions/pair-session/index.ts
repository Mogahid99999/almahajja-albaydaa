// =============================================================================
// pair-session — the live recitation between two Quran companions (TRD 11.2).
// Deployed with --no-verify-jwt: a student's call carries his session, which the
// database itself checks (quran_pair runs as him); the coordinator's call
// carries a note signed with our shared secret.
//
// Secrets: PAIR_SECRET (one per environment, the same as the coordinator's),
// PAIR_COORDINATOR_URL (https://…, reached for «declined» only).
//
// From a student:
//   { op: ask|yes|again, id, c?, first? }  → { ticket, ws } | { why, id? }
//   { op: no|off, id }                     → {}
//   { op: finish, receipt }                → { ok }   what the coordinator signed; either phone, once
// From the coordinator: { back: signed { op: soon } | { op: call, to, id } }
//
// One call to ask, one to answer, one at the end. Nothing here while they wait
// or recite.
// =============================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

import { type Receipt, seal, unseal } from "../_shared/pairSeal.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("PAIR_SECRET") ?? "";
const COORDINATOR = (Deno.env.get("PAIR_COORDINATOR_URL") ?? "").replace(/\/$/, "");
const TICKET_S = 120;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!SECRET) return json({ error: "not set up" }, 503);
  const p = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!p || typeof p !== "object") return json({ error: "bad_request" }, 400);
  const admin = createClient(URL_, SERVICE, opts);

  if ("back" in p) {
    const m = await unseal<{ op: string; to?: string; id?: string }>(SECRET, "back", p.back);
    if (!m) return json({ error: "forbidden" }, 403);
    const r = m.op === "soon" ? await admin.rpc("quran_pair_soon") : m.op === "call" ? await admin.rpc("quran_pair_called", { p_to: m.to, p_id: m.id }) : null;
    if (!r) return json({ error: "bad_request" }, 400);
    if (r.error) return json({ error: "server_error" }, 500);
    return json(m.op === "soon" ? { soon: r.data } : {});
  }

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization) return json({ error: "unauthorized" }, 401);

  if (p.op === "finish") {
    // The receipt vouches for itself, so it may come late, and from either phone.
    const r = await unseal<Receipt>(SECRET, "receipt", p.receipt);
    if (!r) return json({ error: "bad_receipt" }, 400);
    const { data, error } = await admin.rpc("quran_pair_finish", { p: r });
    return error ? json({ error: "server_error" }, 500) : json({ ok: data });
  }

  const me = createClient(URL_, ANON, { ...opts, global: { headers: { Authorization: authorization } } });
  const { data, error } = await me.rpc("quran_pair", { p: { op: p.op, id: p.id, c: p.c, first: p.first } });
  if (error) {
    const code = error.code === "42501" ? 403 : error.code?.startsWith("PGRST3") ? 401 : error.code?.startsWith("22") ? 400 : 500;
    if (code === 500) console.error("quran_pair", error.code, error.message);
    return json({ error: code === 403 ? "off" : "failed" }, code);
  }
  if (data.no && p.op === "no" && COORDINATOR) {
    // Told at once to the one who is waiting; if it is not, the request ends by itself.
    await fetch(`${COORDINATOR}/edge`, { method: "POST", body: await seal(SECRET, "edge", { op: "decline", id: data.no }, 60), signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
  if (!data.a) return json(data);
  return json({ id: data.id, ticket: await seal(SECRET, "ticket", { id: data.id, a: data.a, b: data.b, u: data.u }, TICKET_S), ws: `${COORDINATOR.replace(/^http/, "ws")}/ws` });
});
