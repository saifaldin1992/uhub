// uhub: the platform owner creates the first admin account of an institution.
// Runs on the server with the service key (never sent to the browser).
// Checks that the caller is the platform owner, creates the Supabase Auth user with a random
// temporary password, links it to a person with a staff record number (18 digits, docs/sis/07), grants university_admin,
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
  const { data: inst, error: instErr } = await admin.from("institutions").select("code, gov, status, number").eq("code", code).maybeSingle();
  if (instErr) { console.error("institution lookup failed:", instErr.message); return json({ error: "could not read the institution" }, 500, origin); }
  if (!inst) return json({ error: "institution not found" }, 404, origin);
  if (!inst.number) return json({ error: "activate the institution number first" }, 409, origin);

  // 3. the person and the staff record number by the standard (docs/sis/07): category 3, issue reason APPOINTMENT_STAFF
  const { data: person, error: personErr } = await admin.from("persons")
    .insert({ full_name: fullName, institution_code: code, password_hash: "external-auth", must_change_password: true })
    .select("id").single();
  if (personErr || !person) {
    console.error("person insert failed:", personErr?.message);
    return json({ error: "could not create the person record" }, 500, origin);
  }
  const { data: rec, error: recErr } = await admin.rpc("sis_issue_internal",
    { p_inst: code, p_person: person.id, p_category: 3, p_reason: "APPOINTMENT_STAFF" });
  if (recErr || !rec?.[0]) {
    console.error("record issue failed:", recErr?.message);
    const unactivated = /activate the institution number/.test(recErr?.message ?? "");
    return json({ error: unactivated ? "activate the institution number first" : "could not issue a record number" }, unactivated ? 409 : 500, origin);
  }
  const unified = String(rec[0].full_number).trim();
  await admin.from("persons").update({ uid: unified }).eq("id", person.id);
  const { data: unit } = await admin.from("org_units").select("id").eq("institution_code", code).eq("code", "00").maybeSingle();
  if (unit) await admin.from("employment_assignments").insert({ institution_code: code, record_id: rec[0].record_id, unit_id: unit.id,
    job_title: "مسؤول المؤسسة", position: "university_admin" });

  // 4. auth user with a temporary password
  const password = tempPassword();
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: `p-${person.id}@${EMAIL_DOMAIN}`, password, email_confirm: true, user_metadata: { person_id: person.id },
  });
  if (authErr || !created?.user) return json({ error: `could not create the login: ${authErr?.message ?? "unknown"}` }, 500, origin);
  await admin.from("persons").update({ auth_user_id: created.user.id }).eq("id", person.id);

  // 5. the admin role (the person and the record number stay even if this fails; they are never deleted)
  const { error: roleErr } = await admin.from("role_assignments").insert({
    person_id: person.id, role: "university_admin", scope_type: "university", scope_code: code, granted_by: ownerPersonId,
  });
  if (roleErr) {
    console.error("role insert failed:", roleErr.message);
    return json({ error: "could not grant the admin role" }, 500, origin);
  }

  await admin.from("audit_log").insert({
    actor_id: ownerPersonId, action: "institution.admin_created", target: code,
    details: { uid: unified }, institution_code: code,
  });

  return json({ uid: unified, temporary_password: password, full_name: fullName, institution_code: code }, 200, origin);
});
