// uhub: the platform owner resets the password of an institution admin account.
// Runs on the server with the service key (never sent to the browser). Checks that the caller is the platform owner
// and that the target holds an active admin role in that institution, sets a random temporary password, forces a
// change at the next sign-in, writes the audit log, and returns the temporary password ONCE.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://uhub-staging.uhubwaw.workers.dev",
  "https://uhub-production.uhubwaw.workers.dev",
  "http://127.0.0.1:8787",
  "http://localhost:8787",
];

function cors(origin: string | null) {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
    "access-control-allow-methods": "POST, OPTIONS",
    "vary": "origin",
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "content-type": "application/json" } });
}

function tempPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // 1. the caller must be the platform owner (checked with the caller's own session)
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get("authorization") ?? "" } } });
  const { data: isOwner, error: ownerErr } = await asCaller.rpc("is_platform_owner");
  if (ownerErr || isOwner !== true) return json({ error: "only the platform owner can reset admin passwords" }, 403, origin);
  const { data: ownerPersonId } = await asCaller.rpc("current_person_id");

  // 2. validate input
  let body: { institution_code?: string; person_id?: string };
  try { body = await req.json(); } catch { return json({ error: "invalid JSON" }, 400, origin); }
  const code = (body.institution_code ?? "").trim();
  const personId = (body.person_id ?? "").trim();
  if (!/^\d{3}$/.test(code)) return json({ error: "institution code must be 3 digits" }, 400, origin);
  if (!/^[0-9a-f-]{36}$/i.test(personId)) return json({ error: "invalid person id" }, 400, origin);

  // 3. the target must be an active admin of that institution (the owner cannot reset anyone else)
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: role } = await admin.from("role_assignments").select("id")
    .eq("person_id", personId).eq("role", "university_admin").eq("scope_type", "university")
    .eq("scope_code", code).is("revoked_at", null).maybeSingle();
  if (!role) return json({ error: "this person is not an active admin of the institution" }, 404, origin);
  const { data: person } = await admin.from("persons").select("uid, full_name, auth_user_id").eq("id", personId).maybeSingle();
  if (!person?.auth_user_id) return json({ error: "the admin has no login account" }, 404, origin);

  // 4. new temporary password, forced change at next sign-in
  const password = tempPassword();
  const { error: authErr } = await admin.auth.admin.updateUserById(person.auth_user_id, { password });
  if (authErr) { console.error("password update failed:", authErr.message); return json({ error: "could not reset the password" }, 500, origin); }
  const { error: flagErr } = await admin.from("persons").update({ must_change_password: true }).eq("id", personId);
  if (flagErr) console.error("must_change_password flag failed:", flagErr.message);

  await admin.from("audit_log").insert({
    actor_id: ownerPersonId, action: "institution.admin_password_reset", target: code,
    details: { uid: String(person.uid).trim() }, institution_code: code,
  });

  return json({ uid: String(person.uid).trim(), full_name: person.full_name, temporary_password: password, institution_code: code }, 200, origin);
});
