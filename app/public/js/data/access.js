// Access control (docs/cards 04–05, phase 3): zones and points, devices and their synchronisation, entry policies,
// individual exceptions and the access events. Writes go through server functions that check the caller.
import { db, rpc } from './client.js';

export const zones = (code) => db.from('access_zones').select('*').eq('institution_code', code).order('code');
export const points = (code) => db.from('access_points').select('*').eq('institution_code', code).order('name');
export const devices = (code) => db.from('devices')
  .select('id,name,kind,vendor,adapter,active,last_seen,acked_version,acked_at,created_at').eq('institution_code', code).order('name');
export const syncVersion = (code) => db.from('access_sync').select('version,changed_at').eq('institution_code', code).maybeSingle();
export const rules = (code) => db.from('access_rules').select('*').eq('institution_code', code).order('category');
export const grants = (code) => db.from('access_grants').select('*,person:persons!person_id(full_name)')
  .eq('institution_code', code).order('created_at', { ascending: false }).limit(500);
export const events = (code) => db.from('access_events')
  .select('id,at,direction,result,deny_reason,floor_code,point_id,device_id,person:persons!person_id(full_name),card:cards!card_id(card_number)')
  .eq('institution_code', code).order('at', { ascending: false }).limit(1000);

export const saveZone = (code, z) => rpc('access_zone_save', { p_inst: code, p_parent: z.parent || null, p_kind: z.kind, p_code: z.code,
  p_name: z.name });
export const savePoint = (code, p) => rpc('access_point_save', { p_inst: code, p_zone: p.zone, p_name: p.name, p_kind: p.kind,
  p_direction: p.direction, p_device: p.device || null });
export const setPoint = (id, device, active) => rpc('access_point_set', { p_point: id, p_device: device || null, p_active: active });
export const registerDevice = (code, d) => rpc('device_register', { p_inst: code, p_name: d.name, p_kind: d.kind, p_vendor: d.vendor });
export const setDeviceActive = (id, active) => rpc('device_set_active', { p_device: id, p_active: active });
export const addRule = (code, r) => rpc('access_rule_add', { p_inst: code, p_category: Number(r.category), p_zone: r.zone,
  p_days: r.days, p_from: r.from, p_to: r.to });
export const setRuleActive = (id, active) => rpc('access_rule_set_active', { p_rule: id, p_active: active });
export const seedDefaults = (code) => rpc('access_seed_defaults', { p_inst: code });
export const addGrant = (code, g) => rpc('access_grant_add', { p_inst: code, p_person: g.person, p_zone: g.zone, p_valid_from: g.from || null,
  p_valid_to: g.to, p_days: g.days, p_from: g.fromTime || null, p_to: g.toTime || null, p_reason: g.reason,
  p_approved_by: g.approvedBy, p_ref: g.ref || null });
export const revokeGrant = (id) => rpc('access_grant_revoke', { p_grant: id });
export const renewGrant = (id, to, approvedBy, ref) => rpc('access_grant_renew', { p_grant: id, p_to: to, p_approved_by: approvedBy, p_ref: ref || null });
/** Entry events searched in the database: a date range (at most a year), optional name / card / point text and result. */
export const searchEvents = (code, f) => rpc('access_events_search', { p_inst: code, p_from: f.from, p_to: f.to,
  p_text: f.text || null, p_result: f.result || null });
export const setZoneActive = (id, active) => rpc('access_zone_set_active', { p_zone: id, p_active: active });
export const expiring = (code) => rpc('access_expiring', { p_inst: code });

/** A supporting document (PDF or image) kept privately with the exception; only the admin and the card office read it. */
export async function attachGrantDoc(grantId, file) {
  const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z]/g, '') || 'pdf';
  const path = `${grantId}/${Date.now().toString(36)}.${ext}`;
  const { error } = await db.storage.from('access-docs').upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { data: null, error };
  return rpc('access_grant_set_doc', { p_grant: grantId, p_path: path });
}
export async function grantDocLink(path) {
  const { data, error } = await db.storage.from('access-docs').createSignedUrl(path, 120);
  return { data: data?.signedUrl || null, error };
}
