// uhub: public verification of a university card (docs/cards 7, decision C8). Anyone who scans the card's QR code reaches
// this function through the app's verification page. POST { token } → { valid } and, only when valid, the name, the role,
// the institution and a short-lived photo link. Never any number. Every failure gives the same answer after a short wait.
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
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "content-type": "application/json", "cache-control": "no-store" } });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);
  const invalid = async (reason?: string) => { await new Promise((r) => setTimeout(r, 300)); return json({ valid: false, reason }, 200, origin); };

  let b: { token?: string };
  try { b = await req.json(); } catch { return invalid(); }
  const token = String(b.token ?? "").trim();
  if (!/^[0-9a-f]{32}\.[0-9]{1,6}\.(P0|D[0-9]{1,12})\.[0-9a-f]{24}$/.test(token)) return invalid();

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc("card_verify", { p_token: token });
  if (error) { console.error("card_verify failed:", error.message); return invalid(); }
  if (!data?.valid) return invalid(data?.reason);
  let photo: string | null = null;
  if (data.photo) {
    const { data: link } = await admin.storage.from("person-photos").createSignedUrl(data.photo, 120);
    photo = link?.signedUrl ?? null;
  }
  return json({ valid: true, full_name: data.full_name, full_name_en: data.full_name_en, category: data.category,
    institution: data.institution, digital: data.digital, photo }, 200, origin);
});
