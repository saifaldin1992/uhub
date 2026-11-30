// uhub: an institution admin creates student / teacher accounts and resets their passwords.
// Runs on the server with the service key (never sent to the browser). Every request is checked against the
// caller's own session: the caller must be the active university admin of the institution concerned.
//   POST { action: "create", institution_code, kind: "student"|"teacher", full_name, faculty_code, year?, level?, section?, shift?, degree? }
//   POST { action: "create", institution_code, kind: "staff", full_name }   (administrative employee: registration office)
//   POST { action: "create_many", institution_code, rows: [ same fields as "create" ] }   (import, up to 50 rows per call)
//   POST { action: "reset", institution_code, person_id }
// The temporary password is returned ONCE and must be changed at the next sign-in.
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://uhub-staging.uhubwaw.workers.dev",
  "https://uhub-production.uhubwaw.workers.dev",
  "http://127.0.0.1:8787",
  "http://localhost:8787",
];
const EMAIL_DOMAIN = "accounts.uhub.example";
const DEGREES = ["technical_diploma", "bachelor", "higher_diploma", "master", "phd"];

const cors = (origin: string | null) => ({
  "access-control-allow-origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "vary": "origin",
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "content-type": "application/json" } });

function tempPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => alphabet[b % alphabet.length]).join("");
}

type Body = {
  action?: string; institution_code?: string; kind?: string; full_name?: string; faculty_code?: string;
  year?: number; level?: number; section?: string | null; shift?: string; degree?: string; person_id?: string; rows?: Body[];
};
type Fail = { error: string; status: number };

async function createAccount(admin: SupabaseClient, b: Body, code: string, gov: string, actor: string): Promise<object | Fail> {
  const kind = ["student", "teacher", "staff"].includes(b.kind ?? "") ? b.kind as string : "";
  const name = (b.full_name ?? "").trim();
  const fac = kind === "staff" ? "00" : (b.faculty_code ?? "").trim();   // 00 = administration
  const year = Number(b.year) || new Date().getUTCFullYear();
  if (!kind) return { error: "kind must be student, teacher or staff", status: 400 };
  if (name.length < 3 || name.length > 120) return { error: "full name is required (3 to 120 characters)", status: 400 };
  if (!/^\d{2}$/.test(fac)) return { error: "faculty code must be 2 digits", status: 400 };
  if (year < 2000 || year > 2100) return { error: "invalid year", status: 400 };
  if (kind !== "staff") {
    const { data: faculty } = await admin.from("faculties").select("code").eq("institution_code", code).eq("code", fac).maybeSingle();
    if (!faculty) return { error: "faculty not found in this institution", status: 404 };
  }

  // number: institution number (7) | year (2) | unit (2) | sequence (0001-8999 students, 9000-9999 staff) | check
  const { data: uid, error: uidErr } = await admin.rpc("next_uid_v2",
    { p_kind: kind === "student" ? "student" : "staff", p_year: year, p_inst: code, p_unit: fac });
  if (uidErr || !uid) {
    console.error("next_uid_v2 failed:", uidErr?.message);
    if (/activate the institution number/.test(uidErr?.message ?? "")) return { error: "activate the institution number first", status: 409 };
    return { error: "could not issue a unified number", status: 500 };
  }
  const unified = String(uid).trim();
  const password = tempPassword();
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: `${unified}@${EMAIL_DOMAIN}`, password, email_confirm: true, user_metadata: { uid: unified },
  });
  if (authErr || !created?.user) return { error: `could not create the login: ${authErr?.message ?? "unknown"}`, status: 500 };

  const undo = async (personId?: string) => {
    if (personId) await admin.from("persons").delete().eq("id", personId);
    await admin.auth.admin.deleteUser(created.user.id);
  };
  const { data: person, error: personErr } = await admin.from("persons")
    .insert({ uid: unified, full_name: name, auth_user_id: created.user.id, must_change_password: true }).select("id").single();
  if (personErr || !person) { await undo(); return { error: "could not create the person record", status: 500 }; }

  const role = kind === "staff" ? "registrar" : kind;
  if (kind === "staff") return finish(admin, person.id, role, code, actor, unified, name, kind, password);
  const row = kind === "student"
    ? { person_id: person.id, institution_code: code, faculty_code: fac, enrollment_year: year,
        level: Number(b.level) || 1, section: (b.section ?? '').toString().trim() || null,
        shift: b.shift === "evening" ? "evening" : "morning", degree: DEGREES.includes(b.degree ?? "") ? b.degree : "bachelor" }
    : { person_id: person.id, institution_code: code, faculty_code: fac, hire_year: year, permissions: ["grades", "attendance"] };
  const { error: rowErr } = await admin.from(kind === "student" ? "students" : "teachers").insert(row);
  if (rowErr) {
    await undo(person.id);
    const limit = /plan limit/.test(rowErr.message);
    return { error: limit ? "plan limit reached: ask the platform owner to upgrade the plan" : "could not create the record", status: limit ? 409 : 500 };
  }
  return finish(admin, person.id, role, code, actor, unified, name, kind, password);
}

async function finish(admin: SupabaseClient, personId: string, role: string, code: string, actor: string,
                      unified: string, name: string, kind: string, password: string) {
  await admin.from("role_assignments").insert({ person_id: personId, role, scope_type: "university", scope_code: code, granted_by: actor });
  await admin.from("audit_log").insert({ actor_id: actor, action: "person.created", target: unified,
    details: { kind, name }, institution_code: code });
  return { uid: unified, full_name: name, kind, temporary_password: password };
}

/** Import: creates each row on its own, so one bad row does not stop the others. */
async function createMany(admin: SupabaseClient, b: Body, code: string, gov: string, actor: string): Promise<object | Fail> {
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (!rows.length || rows.length > 50) return { error: "send between 1 and 50 rows", status: 400 };
  const results = [];
  for (const [i, row] of rows.entries()) {
    const r = await createAccount(admin, row, code, gov, actor);
    results.push("error" in r ? { row: i + 1, error: (r as Fail).error } : { row: i + 1, ...r });
  }
  return { results };
}

async function resetPassword(admin: SupabaseClient, b: Body, code: string, actor: string): Promise<object | Fail> {
  const personId = (b.person_id ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(personId)) return { error: "invalid person id", status: 400 };
  const [{ data: st }, { data: te }, { data: staff }] = await Promise.all([
    admin.from("students").select("person_id").eq("person_id", personId).eq("institution_code", code).maybeSingle(),
    admin.from("teachers").select("person_id").eq("person_id", personId).eq("institution_code", code).maybeSingle(),
    admin.from("role_assignments").select("id").eq("person_id", personId).eq("role", "registrar")
      .eq("scope_type", "university").eq("scope_code", code).is("revoked_at", null).maybeSingle(),
  ]);
  if (!st && !te && !staff) return { error: "this person is not a member of the institution", status: 404 };
  const { data: person } = await admin.from("persons").select("uid, full_name, auth_user_id").eq("id", personId).maybeSingle();
  if (!person?.auth_user_id) return { error: "this person has no login account", status: 404 };
  const password = tempPassword();
  const { error } = await admin.auth.admin.updateUserById(person.auth_user_id, { password });
  if (error) { console.error("password update failed:", error.message); return { error: "could not reset the password", status: 500 }; }
  await admin.from("persons").update({ must_change_password: true }).eq("id", personId);
  const unified = String(person.uid).trim();
  await admin.from("audit_log").insert({ actor_id: actor, action: "person.password_reset", target: unified, details: {}, institution_code: code });
  return { uid: unified, full_name: person.full_name, temporary_password: password };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);

  let b: Body;
  try { b = await req.json(); } catch { return json({ error: "invalid JSON" }, 400, origin); }
  const code = (b.institution_code ?? "").trim();
  if (!/^\d{3}$/.test(code)) return json({ error: "institution code must be 3 digits" }, 400, origin);

  // the caller must be the active university admin of this institution (checked with the caller's own session)
  const url = Deno.env.get("SUPABASE_URL")!;
  const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("authorization") ?? "" } } });
  const { data: isAdmin } = await asCaller.rpc("has_role", { p_role: "university_admin", p_inst: code });
  if (isAdmin !== true) return json({ error: "only the active university admin of this institution can do this" }, 403, origin);
  const { data: actor } = await asCaller.rpc("current_person_id");

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: inst } = await admin.from("institutions").select("gov").eq("code", code).maybeSingle();
  if (!inst) return json({ error: "institution not found" }, 404, origin);

  const result = b.action === "create" ? await createAccount(admin, b, code, inst.gov, actor)
    : b.action === "create_many" ? await createMany(admin, b, code, inst.gov, actor)
    : b.action === "reset" ? await resetPassword(admin, b, code, actor)
    : { error: "unknown action", status: 400 };
  if ("error" in result) return json({ error: result.error }, (result as Fail).status, origin);
  return json(result, 200, origin);
});
