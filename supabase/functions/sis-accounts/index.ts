// uhub: create members by the numbering standard (docs/sis/05). The database function sis_create_member is called
// WITH THE CALLER'S SESSION, so every permission rule applies (registration office: students; HR: staff). Then, when the
// person has no login yet, a login is created with a temporary password that is returned once.
// Every number is its own account (decision 11): a new number for someone already in the institution (person_id) creates a
// new person linked to the earlier one, with its own login; their current card photo is copied to the new account.
//   POST { action: "create", institution_code, category: 1|2|3|4, full_name, unit?, department?, stage?, section?,
//          shift?, degree?, job_title?, rank?, reason?, person_id?, previous_record?, birth_date?, gender?, mother_name?,
//          channel?, academic_year?, decision_number?, decision_date? }   (the last four record the admission decision)
//   POST { action: "create_many", institution_code, rows: [ same fields ] }   (up to 50 rows)
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://uhub-staging.uhubwaw.workers.dev",
  "https://uhub-production.uhubwaw.workers.dev",
  "http://127.0.0.1:8787",
  "http://localhost:8787",
];
const EMAIL_DOMAIN = "accounts.uhub.example";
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

type Row = Record<string, unknown>;
type Result = { ok: true; data: Row } | { ok: false; error: string };

/** The earlier account's current photo, copied for the new account (the first card of a number is free; decision 12). */
async function copyPhoto(asCaller: SupabaseClient, admin: SupabaseClient, from: string, to: string) {
  const { data: ph } = await admin.from("person_photos").select("path").eq("person_id", from).is("replaced_at", null).maybeSingle();
  if (!ph?.path) return;
  const target = `${to}/${Date.now().toString(36)}.${String(ph.path).split(".").pop()}`;
  const { error } = await admin.storage.from("person-photos").copy(ph.path, target);
  if (error) { console.error("photo copy failed:", error.message); return; }
  const { error: setErr } = await asCaller.rpc("set_person_photo", { p_person: to, p_path: target });
  if (setErr) console.error("photo not set:", setErr.message);
}

async function createOne(asCaller: SupabaseClient, admin: SupabaseClient, inst: string, r: Row): Promise<Result> {
  const { data, error } = await asCaller.rpc("sis_create_member", {
    p_inst: inst, p_category: Number(r.category), p_full_name: String(r.full_name ?? ""), p_unit: String(r.unit ?? "00"),
    p_reason: r.reason ?? null, p_person: r.person_id ?? null, p_previous: r.previous_record ?? null,
    p_department: r.department ?? null, p_stage: Number(r.stage) || 1, p_section: r.section ?? null,
    p_shift: r.shift === "evening" ? "evening" : "morning", p_degree: r.degree ?? "bachelor", p_job_title: r.job_title ?? null,
    p_rank: r.rank ?? null, p_birth: r.birth_date ?? null, p_gender: r.gender ?? null, p_mother: r.mother_name ?? null,
  });
  if (error || !data?.[0]) return { ok: false, error: error?.message ?? "could not create the member" };
  const m = data[0];
  if (Number(r.category) === 1 && r.channel) {   // the admission decision behind the record (docs/sis/05)
    const { error: admErr } = await asCaller.rpc("sis_record_admission", { p_record: m.record_id, p_channel: String(r.channel),
      p_academic_year: r.academic_year ?? null, p_decision_number: r.decision_number ?? null, p_decision_date: r.decision_date ?? null });
    if (admErr) console.error("admission not recorded:", admErr.message);
  }
  const out: Row = { person_id: m.person_id, record_id: m.record_id, full_number: String(m.full_number).trim(),
    uid: String(m.full_number).trim(),
    record_number: String(m.full_number).trim().slice(7), full_name: r.full_name };
  if (!m.needs_login) return { ok: true, data: out };
  const password = tempPassword();
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: `p-${m.person_id}@${EMAIL_DOMAIN}`, password, email_confirm: true, user_metadata: { person_id: m.person_id },
  });
  if (authErr || !created?.user) return { ok: true, data: { ...out, login_error: "the number was issued; create the login with a password reset" } };
  await admin.from("persons").update({ auth_user_id: created.user.id, must_change_password: true }).eq("id", m.person_id);
  if (r.person_id) await copyPhoto(asCaller, admin, String(r.person_id), m.person_id);
  return { ok: true, data: { ...out, temporary_password: password } };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);
  let b: Row & { rows?: Row[] };
  try { b = await req.json(); } catch { return json({ error: "invalid JSON" }, 400, origin); }
  const inst = String(b.institution_code ?? "").trim();
  if (!/^\d{3}$/.test(inst)) return json({ error: "institution code must be 3 digits" }, 400, origin);

  const url = Deno.env.get("SUPABASE_URL")!;
  const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("authorization") ?? "" } } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  if (b.action === "create") {
    const r = await createOne(asCaller, admin, inst, b);
    return r.ok ? json(r.data, 200, origin) : json({ error: r.error }, /not allowed/.test(r.error) ? 403 : 400, origin);
  }
  if (b.action === "create_many") {
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!rows.length || rows.length > 50) return json({ error: "send between 1 and 50 rows" }, 400, origin);
    const results = [];
    for (const [i, row] of rows.entries()) {
      const r = await createOne(asCaller, admin, inst, row);
      results.push(r.ok ? { row: i + 1, ...r.data } : { row: i + 1, error: r.error });
    }
    return json({ results }, 200, origin);
  }
  return json({ error: "unknown action" }, 400, origin);
});
