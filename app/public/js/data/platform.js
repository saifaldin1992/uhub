// Platform level: institutions and their admins, join requests, notices, audit log, platform settings.
import { db, rpc } from './client.js';

/** Returns { data, error } from a server-side function call, with the server's own error message when it has one. */
async function invokeFn(name, body) {
  const { data, error } = await db.functions.invoke(name, { body });
  if (!error) return { data, error: null };
  let message = error.message;
  try { message = (await error.context.json()).error || message; } catch { /* keep the generic message */ }
  return { data: null, error: { message } };
}

/* institutions */
export const overview = () => rpc('owner_overview');
export const createInstitution = (code, name, gov, type) =>
  rpc('create_institution', { p_code: code, p_name: name, p_gov: gov, p_type: type });
export const updateInstitution = (code, f) => rpc('owner_update_institution', {
  p_code: code, p_name: f.name, p_contact_name: f.contactName, p_contact_email: f.contactEmail, p_contact_phone: f.contactPhone,
});
export const setInstitutionStatus = (code, status, reason) =>
  rpc('set_institution_status', { p_code: code, p_status: status, p_reason: reason });
export const institutionHistory = (code) => db.from('audit_log').select('at,action,target,details')
  .eq('target', code).order('at', { ascending: false }).limit(50);

/* institution admins */
export const institutionAdmins = (code) => rpc('owner_institution_admins', { p_code: code });
/** Creates an admin account on the server; returns { data: { uid, temporary_password, ... } } once. */
export const createAdmin = (code, fullName) => invokeFn('owner-create-admin', { institution_code: code, full_name: fullName });
export const resetAdminPassword = (code, personId) => invokeFn('owner-reset-admin', { institution_code: code, person_id: personId });
export const revokeAdmin = (code, personId, reason) =>
  rpc('owner_revoke_admin', { p_code: code, p_person: personId, p_reason: reason });

/* join requests */
export const submitJoinRequest = (payload) => db.from('institution_requests').insert(payload);
export const joinRequests = () => db.from('institution_requests').select('*').order('created_at', { ascending: false }).limit(200);
export async function pendingRequestCount() {
  const { count } = await db.from('institution_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  return count || 0;
}
export const approveRequest = (id, code) => rpc('approve_institution_request', { p_request: id, p_code: code });
export const rejectRequest = (id, reason) => rpc('reject_institution_request', { p_request: id, p_reason: reason });

/* notices and audit */
export const notices = (limit, cols = '*') =>
  db.from('platform_notices').select(cols).order('created_at', { ascending: false }).limit(limit);
export const postNotice = (title, body, audience) => rpc('owner_post_notice', { p_title: title, p_body: body, p_audience: audience });
export const deleteNotice = (id) => rpc('owner_delete_notice', { p_id: id });
export const auditLog = () => db.from('audit_log').select('at,action,target,details').order('at', { ascending: false }).limit(100);

/* platform settings (readable by everyone, including visitors) */
export async function settings() {
  const { data } = await db.from('platform_settings').select('*').maybeSingle();
  return data || { join_requests_open: true };
}
export const updateSettings = (s) => rpc('owner_update_settings', {
  p_join_open: s.joinOpen, p_email: s.email, p_phone: s.phone, p_maintenance: s.maintenance, p_grace: s.graceDays,
});
