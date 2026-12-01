// Resets of a member's password or two-step verification (institution-accounts): checks, the reset itself, the audit and the
// notice the person sees at the next sign-in. See index.ts for who may call them.
import { SupabaseClient } from "jsr:@supabase/supabase-js@2";

export type Body = {
  action?: string; institution_code?: string; kind?: string; full_name?: string; faculty_code?: string;
  year?: number; level?: number; section?: string | null; shift?: string; degree?: string; person_id?: string; rows?: Body[];
  reason?: string; identity_checked?: boolean;
};
export type Caller = { actor: string; isAdmin: boolean };
export type Fail = { error: string; status: number };

export function tempPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => alphabet[b % alphabet.length]).join("");
}

/** Checks a reset request: a member of the institution, not the caller, admins and officers only by the admin, a reason and
 *  the in-person identity check. Returns the person or a refusal. */
async function resetTarget(admin: SupabaseClient, b: Body, code: string, caller: Caller) {
  const personId = (b.person_id ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(personId)) return { error: "invalid person id", status: 400 } as Fail;
  const reason = (b.reason ?? "").trim();
  if (reason.length < 3 || reason.length > 200) return { error: "write the reason (3 to 200 characters)", status: 400 } as Fail;
  if (b.identity_checked !== true) return { error: "confirm that the identity was checked in person", status: 400 } as Fail;
  if (personId === caller.actor) return { error: "you cannot reset your own account here", status: 403 } as Fail;
  const [{ data: rec }, { data: st }, { data: te }, { data: roles }] = await Promise.all([
    admin.from("person_records").select("id").eq("person_id", personId).eq("institution_code", code).in("status", ["active", "suspended"]).limit(1),
    admin.from("students").select("person_id").eq("person_id", personId).eq("institution_code", code).maybeSingle(),
    admin.from("teachers").select("person_id").eq("person_id", personId).eq("institution_code", code).maybeSingle(),
    admin.from("role_assignments").select("role").eq("person_id", personId).eq("scope_type", "university").eq("scope_code", code)
      .is("revoked_at", null),
  ]);
  const roleNames = (roles ?? []).map((r: { role: string }) => r.role);
  if (!rec?.length && !st && !te && !roleNames.length) return { error: "this person is not a member of the institution", status: 404 } as Fail;
  if (!caller.isAdmin && roleNames.some((r: string) => r === "university_admin" || r === "security_officer")) {
    return { error: "only the institution admin can reset this account", status: 403 } as Fail;
  }
  const { data: person } = await admin.from("persons").select("uid, full_name, auth_user_id").eq("id", personId).maybeSingle();
  if (!person?.auth_user_id) return { error: "this person has no login account", status: 404 } as Fail;
  return { personId, reason, person };
}

async function audit(admin: SupabaseClient, caller: Caller, action: string, uid: string, reason: string, code: string, personId: string) {
  await admin.from("persons").update({ security_notice: { kind: action, at: new Date().toISOString() } }).eq("id", personId);
  await admin.from("audit_log").insert({ actor_id: caller.actor, action, target: uid, institution_code: code,
    details: { reason, identity_checked: true, by: caller.isAdmin ? "university_admin" : "security_officer" } });
}

export async function resetPassword(admin: SupabaseClient, b: Body, code: string, caller: Caller): Promise<object | Fail> {
  const t = await resetTarget(admin, b, code, caller);
  if ("error" in t) return t;
  const password = tempPassword();
  const { error } = await admin.auth.admin.updateUserById(t.person.auth_user_id, { password });
  if (error) { console.error("password update failed:", error.message); return { error: "could not reset the password", status: 500 }; }
  await admin.from("persons").update({ must_change_password: true }).eq("id", t.personId);
  const unified = String(t.person.uid).trim();
  await audit(admin, caller, "person.password_reset", unified, t.reason, code, t.personId);
  return { uid: unified, full_name: t.person.full_name, temporary_password: password };
}

/** Removes the person's authenticator app(s): they sign in with their password and set up two-step verification again. */
export async function resetMfa(admin: SupabaseClient, b: Body, code: string, caller: Caller): Promise<object | Fail> {
  const t = await resetTarget(admin, b, code, caller);
  if ("error" in t) return t;
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: t.person.auth_user_id });
  if (error) { console.error("mfa list failed:", error.message); return { error: "could not read two-step verification", status: 500 }; }
  const factors = data?.factors ?? [];
  for (const f of factors) {
    const { error: delErr } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: t.person.auth_user_id });
    if (delErr) { console.error("mfa delete failed:", delErr.message); return { error: "could not reset two-step verification", status: 500 }; }
  }
  const unified = String(t.person.uid).trim();
  await audit(admin, caller, "person.mfa_reset", unified, t.reason, code, t.personId);
  return { uid: unified, full_name: t.person.full_name, removed: factors.length };
}

