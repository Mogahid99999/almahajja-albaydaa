// =============================================================================
// pair-admin — the admin page of the live recitations (TRD 11.4), from which an
// admin reads the coordinator's state, changes its settings, and ends every
// session in an emergency. The database checks that the caller is an admin and
// notes what is done (quran_pair_admin) before the coordinator hears of it.
//
// { op: get } · { op: set, set: {…} } · { op: kill, reason }
// → { view, log } ; { error: 'down' } when the coordinator does not answer.
// Secrets: PAIR_SECRET, PAIR_COORDINATOR_URL. verify_jwt = true.
// =============================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

import { seal } from "../_shared/pairSeal.ts";

const SECRET = Deno.env.get("PAIR_SECRET") ?? "";
const COORDINATOR = (Deno.env.get("PAIR_COORDINATOR_URL") ?? "").replace(/\/$/, "");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const p = await req.json().catch(() => null) as { op?: string; set?: Record<string, unknown>; reason?: string } | null;
  if (req.method !== "POST" || !p || !["get", "set", "kill"].includes(p.op ?? "")) return json({ error: "bad_request" }, 400);
  const reason = String(p.reason ?? "").trim().slice(0, 300);
  if (p.op === "kill" && reason.length < 3) return json({ error: "reason" }, 400);

  const me = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: log, error } = await me.rpc("quran_pair_admin", { p: { op: p.op, x: p.op === "kill" ? { reason } : p.op === "set" ? p.set ?? {} : {} } });
  if (error) return json({ error: error.code === "42501" ? "forbidden" : "failed" }, error.code === "42501" ? 403 : 500);
  if (!SECRET || !COORDINATOR) return json({ error: "down", log });
  try {
    const r = await fetch(`${COORDINATOR}/edge`, { method: "POST", body: await seal(SECRET, "edge", { op: p.op, set: p.set }, 60), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    return json({ view: await r.json(), log });
  } catch (e) {
    console.error("coordinator", String(e));
    return json({ error: "down", log });
  }
});
