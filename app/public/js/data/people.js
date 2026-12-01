// Persons: the signed-in profile, people lookups and appeals.
import { db, rpc, chunks } from './client.js';
import { myLeadership } from './leader.js';

const byId = (rows) => new Map((rows || []).map((p) => [p.id, p]));

/** Person, student/teacher records and active roles of the signed-in account. */
export async function loadProfile(uid) {
  const { data: person } = await db.from('persons').select('*').eq('uid', uid).single();
  const [{ data: student }, { data: teacher }, { data: roles }, leadership] = await Promise.all([
    db.from('students').select('*').eq('person_id', person.id).maybeSingle(),
    db.from('teachers').select('*').eq('person_id', person.id).maybeSingle(),
    db.from('role_assignments').select('role,scope_type,scope_code').eq('person_id', person.id).is('revoked_at', null),
    myLeadership(),
  ]);
  const code = student?.institution_code || teacher?.institution_code
    || (roles || []).find((r) => r.scope_type === 'university' && r.role !== 'platform_owner')?.scope_code;
  const { data: institution } = code
    ? await db.from('institutions').select('code,name,type,ownership,number,slug').eq('code', code).maybeSingle() : { data: null };
  return { person, student, teacher, roles: roles || [], leadership, institution };
}

/** Map id → { id, uid, full_name, ...extra } for the given person ids. */
export async function personsById(ids, extra = '') {
  if (!ids.length) return new Map();
  const parts = await Promise.all(chunks(ids).map((c) => db.from('persons').select(`id,uid,full_name${extra}`).in('id', c)));
  return byId(parts.flatMap((p) => p.data || []));
}

/** Returns { data } with the updated rows; an empty list means the change was not allowed. */
export const updateContact = (personId, changes) => db.from('persons').update(changes).eq('id', personId).select();

/** How many appeals wait for a decision (a count only). */
export const pendingAppealsCount = async () => (await db.from('restriction_appeals')
  .select('id', { count: 'exact', head: true }).eq('status', 'pending')).count || 0;
export const appeals = () => db.from('restriction_appeals').select('*').order('created_at', { ascending: false });
export const decideAppeal = (id, accept) => rpc('decide_appeal', { p_appeal: id, p_accept: accept });
export const submitAppeal = (message) => rpc('submit_appeal', { p_message: message });

/** Every record number of a person (oldest first), with the reason it was issued and its state. */
export const personRecords = (personId) => db.from('person_records')
  .select('id,record_number,full_number,category,status,issue_reason,issued_at,ended_on,end_reason,cancel_reason,previous_record_id')
  .eq('person_id', personId).order('issued_at');
export const recordReasons = () => db.from('record_reasons').select('code,kind,name_ar').eq('active', true);
/** F-PER-2: people of the institution who may be the same person (same name, and the same or unknown birth date). */
export const possibleDuplicates = (code, name, birth = null, mother = null) =>
  rpc('sis_possible_duplicates', { p_inst: code, p_full_name: name, p_birth: birth || null, p_mother: mother || null });
