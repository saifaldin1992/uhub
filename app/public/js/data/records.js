// Record numbers (docs/sis): capacity, issued numbers, cancelling, the audit trail, and the owner's overview.
import { db, rpc } from './client.js';

/** Used share of each (issue year, category) sequence of an institution. */
export const capacity = (code) => rpc('numbering_capacity', { p_inst: code });

/** Numbers issued by the institution, newest first (the latest 300). A search is answered by the server over ALL the numbers:
 *  digits search the number, anything else the person's name. */
export async function issuedRecords(code, q = '') {
  const digits = q.replace(/\s/g, '');
  const name = q.replace(/[,()*%\\:"']/g, ' ').trim().slice(0, 60);
  const person = name && !/^\d+$/.test(digits) ? 'person:persons!person_id!inner(full_name)' : 'person:persons!person_id(full_name)';
  let query = db.from('person_records')
    .select(`id,person_id,record_number,full_number,category,status,issue_reason,cancel_reason,issued_at,previous_record_id,${person}`)
    .eq('institution_code', code);
  if (/^\d+$/.test(digits)) query = query.like('full_number', `%${digits}%`);
  else if (name) query = query.ilike('person.full_name', `%${name}%`);
  const { data, error } = await query.order('issued_at', { ascending: false }).limit(300);
  return { data: data || [], error };
}

export const cancelRecord = (id, reason) => rpc('cancel_record_number', { p_record: id, p_reason: reason });

/** The institution's audit trail (admin and auditor), newest first. */
export const auditEvents = (code, limit = 200) => db.from('audit_events').select('id,at,action,table_name,row_id,before,after,reason')
  .eq('institution_code', code).order('at', { ascending: false }).limit(limit);

/** Owner: numbers issued per institution, year and category — counts only, no personal data. */
export const numberingOverview = () => rpc('owner_numbering_overview');
