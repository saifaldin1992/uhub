// Platform level: institutions, join requests, plans, subscriptions, notices, audit log.
import { db, rpc } from './client.js';

/* institutions */
export const overview = () => rpc('owner_overview');
export const createInstitution = (code, name, gov, type) =>
  rpc('create_institution', { p_code: code, p_name: name, p_gov: gov, p_type: type });
export const updateInstitution = (code, f) => rpc('owner_update_institution', {
  p_code: code, p_name: f.name, p_contact_name: f.contactName, p_contact_email: f.contactEmail, p_contact_phone: f.contactPhone,
});
export const setInstitutionStatus = (code, status, reason) =>
  rpc('set_institution_status', { p_code: code, p_status: status, p_reason: reason });

/** Creates an institution admin account on the server; returns { data: { uid, temporary_password, ... } }. */
export async function createAdmin(code, fullName) {
  const { data, error } = await db.functions.invoke('owner-create-admin', { body: { institution_code: code, full_name: fullName } });
  if (!error) return { data, error: null };
  let message = error.message;
  try { message = (await error.context.json()).error || message; } catch { /* keep the generic message */ }
  return { data: null, error: { message } };
}

/* join requests */
export const submitJoinRequest = (payload) => db.from('institution_requests').insert(payload);
export const joinRequests = () => db.from('institution_requests').select('*').order('created_at', { ascending: false }).limit(200);
export async function pendingRequestCount() {
  const { count } = await db.from('institution_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  return count || 0;
}
export const approveRequest = (id, code) => rpc('approve_institution_request', { p_request: id, p_code: code });
export const rejectRequest = (id, reason) => rpc('reject_institution_request', { p_request: id, p_reason: reason });

/* plans and subscriptions */
export const plans = (cols = '*') => db.from('plans').select(cols).order('code');
export const planByCode = (code) => db.from('plans').select('name,max_students,max_teachers').eq('code', code).maybeSingle();
export const upsertPlan = (p) => rpc('owner_upsert_plan', {
  p_code: p.code, p_name: p.name, p_max_students: p.maxStudents, p_max_teachers: p.maxTeachers, p_price: p.price, p_active: p.active,
});
export const subscriptionOf = (code) =>
  db.from('subscriptions').select('plan_code,status,starts_on,ends_on').eq('institution_code', code).maybeSingle();
export const setSubscription = (code, s) => rpc('owner_set_subscription', {
  p_code: code, p_plan: s.plan, p_status: s.status, p_starts: s.starts, p_ends: s.ends, p_notes: s.notes,
});

/* notices and audit */
export const notices = (limit, cols = '*') =>
  db.from('platform_notices').select(cols).order('created_at', { ascending: false }).limit(limit);
export const postNotice = (title, body, audience) => rpc('owner_post_notice', { p_title: title, p_body: body, p_audience: audience });
export const auditLog = () => db.from('audit_log').select('at,action,target,details').order('at', { ascending: false }).limit(100);
