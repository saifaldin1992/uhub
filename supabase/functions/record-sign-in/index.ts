// uhub: sign in on an institution link with a record number (docs/sis/02 §2.3).
//   POST { link, number, password }   link = the institution's link name or 7-digit number;
//                                      number = the 11-digit record number (or the full 18 digits)
// Finds the active record, its person and login, checks the password with Supabase Auth and returns the session.
// Every failure gives the same answer, so nobody can learn whether a number exists.
// Guessing is slowed down (migrations 0071, 0073), in 15-minute windows: 10 failures for one number from one address, 50 for one
// number from all addresses, 100 from one address; then «too many attempts» until the window ends. Counting per address means
// someone who knows a student's number locks out only themselves. Any valid-looking number is counted, existing or not, so this
// answer tells nothing either.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://uhub-staging.uhubwaw.workers.dev",
  "https://uhub-production.uhubwaw.workers.dev",
  "http://127.0.0.1:8787",
  "http://localhost:8787",
];
const cors = (origin: string | null) => ({
  "access-control-allow-origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "vary": "origin",
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "content-type": "application/json" } });

// Damm check digit — the same table as damm_check() in the database and core/damm.js in the app
const T = [[0,3,1,7,5,9,8,6,4,2],[7,0,9,2,1,5,4,8,6,3],[4,2,0,6,8,7,1,3,5,9],[1,7,5,0,9,8,3,4,2,6],[6,1,2,3,0,4,5,9,7,8],
  [3,6,7,4,2,0,9,5,8,1],[5,8,6,9,7,2,0,1,3,4],[8,9,4,5,3,6,2,0,1,7],[9,4,3,8,6,1,7,2,0,5],[2,5,8,1,4,3,6,7,9,0]];
const dammValid = (s: string) => /^\d{18}$/.test(s) && [...s].reduce((i, c) => T[i][Number(c)], 0) === 0;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);
  const refuse = async () => { await new Promise((r) => setTimeout(r, 400)); return json({ error: "invalid credentials" }, 401, origin); };

  let b: { link?: string; number?: string; password?: string };
  try { b = await req.json(); } catch { return json({ error: "invalid JSON" }, 400, origin); }
  const link = String(b.link ?? "").trim().toLowerCase();
  const digits = String(b.number ?? "").replace(/\D/g, "");
  const password = String(b.password ?? "");
  if (!link || !password || (digits.length !== 11 && digits.length !== 18)) return refuse();

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const slug = link.replace(/[^a-z0-9-]/g, "");
  const byNumber = /^\d{7}$/.test(link);
  const { data: inst } = await admin.from("institutions").select("code, number")
    .eq(byNumber ? "number" : "slug", byNumber ? link : slug).not("number", "is", null).maybeSingle();
  if (!inst) return refuse();
  const instNumber = String(inst.number).trim();
  const full = digits.length === 11 ? instNumber + digits : digits;
  if (!full.startsWith(instNumber) || !dammValid(full)) return refuse();

  // the person's address as Cloudflare (in front of the server) reports it; the number limit does not depend on it
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || null;
  const { data: allowed } = await admin.rpc("sign_in_allowed", { p_number: full, p_ip: ip });
  if (allowed === false) {
    await new Promise((r) => setTimeout(r, 400));
    return json({ error: "too many attempts" }, 429, origin);
  }
  const fail = async () => { await admin.rpc("sign_in_failed", { p_number: full, p_ip: ip }); return refuse(); };

  const { data: rec } = await admin.from("person_records").select("person_id")
    .eq("full_number", full).in("status", ["active", "suspended"]).maybeSingle();
  if (!rec) return fail();
  const { data: person } = await admin.from("persons").select("auth_user_id, is_active").eq("id", rec.person_id).maybeSingle();
  if (!person?.auth_user_id || !person.is_active) return fail();
  const { data: user } = await admin.auth.admin.getUserById(person.auth_user_id);
  if (!user?.user?.email) return fail();

  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const { data: signed, error } = await anon.auth.signInWithPassword({ email: user.user.email, password });
  // Supabase Auth's own per-address limit (every sign-in comes from this function's address): the server is busy, the password
  // was not judged — say so, and do not count it as a wrong password
  if (error?.status === 429 || error?.code === "over_request_rate_limit") return json({ error: "busy, try again" }, 503, origin);
  if (error || !signed.session) return fail();
  return json({ access_token: signed.session.access_token, refresh_token: signed.session.refresh_token }, 200, origin);
});
