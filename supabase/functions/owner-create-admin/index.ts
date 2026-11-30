// uhub: the platform owner creates the first admin account of an institution.
// Runs on the server with the service key (never sent to the browser).
// Checks that the caller is the platform owner, creates the Supabase Auth user with a random
// temporary password, links it to a person with a unified staff number, grants university_admin,
// writes the audit log, and returns the number and temporary password ONCE.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://uhub-staging.uhubwaw.workers.dev",
  "https://uhub-production.uhubwaw.workers.dev",
  "http://127.0.0.1:8787",
  "http://localhost:8787",
];
const EMAIL_DOMAIN = "accounts.uhub.example";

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
  const authHeader = req.headers.get("authorization") ?? "";

  // 1. the caller must be the platform owner (checked with the caller's own session)
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: isOwner, error: ownerErr } = await asCaller.rpc("is_platform_owner");
  if (ownerErr || isOwner !== true) return json({ error: "only the platform owner can create institution admins" }, 403, origin);
  const { data: ownerPersonId } = await asCaller.rpc("current_person_id");

  // 2. validate input
  let body: { institution_code?: string; full_name?: string };
  try { body = await req.json(); } catch { return json({ error: "invalid JSON" }, 400, origin); }
  const code = (body.institution_code ?? "").trim();
  const fullName = (body.full_name ?? "").trim();
  if (!/^\d{3}$/.test(code)) return json({ error: "institution code must be 3 digits" }, 400, origin);
  if (fullName.length < 3 || fullName.length > 120) return json({ error: "full name is required (3 to 120 characters)" }, 400, origin);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: inst, error: instErr } = await admin.from("institutions").select("code, gov, status").eq("code", code).maybeSingle();
  if (instErr) { console.error("institution lookup failed:", instErr.message); return json({ error: "could not read the institution" }, 500, origin); }
  if (!inst) return json({ error: "institution not found" }, 404, origin);

  // 3. staff number: institution number (7) | year (2) | 00 (presidency) | sequence 9000-9999 | check
  const year = new Date().getUTCFullYear();
  const { data: uid, error: uidErr } = await admin.rpc("next_uid_v2", { p_kind: "staff", p_year: year, p_inst: code, p_unit: "00" });
  if (uidErr || !uid) {
    console.error("next_uid_v2 failed:", uidErr?.message);
    const unactivated = /activate the institution number/.test(uidErr?.message ?? "");
    return json({ error: unactivated ? "activate the institution number first" : "could not issue a unified number" }, unactivated ? 409 : 500, origin);
  }
  const unified = String(uid).trim();

  // 4. auth user with a temporary password
  const password = tempPassword();
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: `${unified}@${EMAIL_DOMAIN}`, password, email_confirm: true, user_metadata: { uid: unified },
  });
  if (authErr || !created?.user) return json({ error: `could not create the login: ${authErr?.message ?? "unknown"}` }, 500, origin);

  // 5. person + role, undo the auth user if anything fails
  const { data: person, error: personErr } = await admin.from("persons")
    .insert({ uid: unified, full_name: fullName, auth_user_id: created.user.id, must_change_password: true })
    .select("id").single();
  if (personErr || !person) {
    console.error("person insert failed:", personErr?.message);
    await admin.auth.admin.deleteUser(created.user.id);
    return json({ error: "could not create the person record" }, 500, origin);
  }
  const { error: roleErr } = await admin.from("role_assignments").insert({
    person_id: person.id, role: "university_admin", scope_type: "university", scope_code: code, granted_by: ownerPersonId,
  });
  if (roleErr) {
    console.error("role insert failed:", roleErr.message);
    await admin.from("persons").delete().eq("id", person.id);
    await admin.auth.admin.deleteUser(created.user.id);
    return json({ error: "could not grant the admin role" }, 500, origin);
  }

  await admin.from("audit_log").insert({
    actor_id: ownerPersonId, action: "institution.admin_created", target: code,
    details: { uid: unified }, institution_code: code,
  });

  return json({ uid: unified, temporary_password: password, full_name: fullName, institution_code: code }, 200, origin);
});
