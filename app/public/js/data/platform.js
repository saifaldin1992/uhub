// Platform level: institutions and their admins, join requests, notices, audit log, platform settings.
import { db, rpc, invoke as invokeFn } from './client.js';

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
  const { data } = await db.from('platform_settings')   // named columns: visitors may not read updated_by (0074)
    .select('id,join_requests_open,support_email,support_phone,maintenance_message,expiry_grace_days,updated_at').maybeSingle();
  return data || { join_requests_open: true };
}
export const updateSettings = (s) => rpc('owner_update_settings', {
  p_join_open: s.joinOpen, p_email: s.email, p_phone: s.phone, p_maintenance: s.maintenance, p_grace: s.graceDays,
});

/* institution numbers (7 digits) and links */
export const institutionNumbers = () => db.from('institutions')
  .select('code,name,type,ownership,gov,status,number,slug,activated_at').order('number', { ascending: true, nullsFirst: true });
export const suggestNumber = (code) => rpc('owner_suggest_institution_number', { p_inst: code });
export const activateInstitution = (code, number, slug) => rpc('owner_activate_institution', { p_inst: code, p_number: number, p_slug: slug });
export const institutionCardData = (code) => db.from('institutions')
  .select('code,name,type,ownership,gov,status,number,slug,activated_at,study_system,contact_name,contact_phone,contact_email')
  .eq('code', code).maybeSingle();

/** Where an institution runs (decision 10): today every institution is in the shared environment. Owner only. */
export const institutionEnvironment = (code) => db.from('institution_environments').select('*').eq('institution_code', code).maybeSingle();
