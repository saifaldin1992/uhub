// Persons: the signed-in profile, institution members, restrictions and appeals.
import { db, rpc } from './client.js';

const byId = (rows) => new Map((rows || []).map((p) => [p.id, p]));

/** Person, student/teacher records and active roles of the signed-in account. */
export async function loadProfile(uid) {
  const { data: person } = await db.from('persons').select('*').eq('uid', uid).single();
  const [{ data: student }, { data: teacher }, { data: roles }] = await Promise.all([
    db.from('students').select('*').eq('person_id', person.id).maybeSingle(),
    db.from('teachers').select('*').eq('person_id', person.id).maybeSingle(),
    db.from('role_assignments').select('role,scope_type,scope_code').eq('person_id', person.id).is('revoked_at', null),
  ]);
  return { person, student, teacher, roles: roles || [] };
}

/** Map id → { id, uid, full_name, ...extra } for the given person ids. */
export async function personsById(ids, extra = '') {
  if (!ids.length) return new Map();
  const { data } = await db.from('persons').select(`id,uid,full_name${extra}`).in('id', ids);
  return byId(data);
}

/** Returns { data } with the updated rows; an empty list means the change was not allowed. */
export const updateContact = (personId, changes) => db.from('persons').update(changes).eq('id', personId).select();

export async function institutionMembers(inst) {
  const [{ data: st }, { data: te }] = await Promise.all([
    db.from('students').select('person_id,faculty_code,status').eq('institution_code', inst),
    db.from('teachers').select('person_id,faculty_code,permissions').eq('institution_code', inst),
  ]);
  const ids = [...(st || []), ...(te || [])].map((x) => x.person_id);
  const people = await personsById(ids, ',restriction,must_change_password');
  return { students: st || [], teachers: te || [], people };
}

export const setRestriction = (personId, level, reason) =>
  rpc('set_person_restriction', { p_person: personId, p_level: level, p_reason: reason });
export const flagPasswordReset = (personId) => rpc('flag_password_reset', { p_target: personId });

export const appeals = () => db.from('restriction_appeals').select('*').order('created_at', { ascending: false });
export const decideAppeal = (id, accept) => rpc('decide_appeal', { p_appeal: id, p_accept: accept });
export const submitAppeal = (message) => rpc('submit_appeal', { p_message: message });
