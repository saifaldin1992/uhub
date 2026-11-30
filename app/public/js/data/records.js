// Record numbers (docs/sis): capacity, issued numbers, cancelling, the audit trail, and the owner's overview.
import { db, rpc } from './client.js';

/** Used share of each (issue year, category) sequence of an institution. */
export const capacity = (code) => rpc('numbering_capacity', { p_inst: code });

/** Issued record numbers of an institution, newest first; `q` filters by number or name (client side, 300 at most). */
export async function issuedRecords(code, q = '') {
  const { data, error } = await db.from('person_records')
    .select(`id,person_id,record_number,full_number,category,status,issue_reason,cancel_reason,issued_at,previous_record_id,
      person:persons!person_id(full_name)`)
    .eq('institution_code', code).order('issued_at', { ascending: false }).limit(300);
  const needle = q.replace(/\s/g, '');
  const rows = (data || []).filter((r) => !needle || String(r.full_number).includes(needle) || (r.person?.full_name || '').includes(q.trim()));
  return { data: rows, error };
}

export const cancelRecord = (id, reason) => rpc('cancel_record_number', { p_record: id, p_reason: reason });

/** The institution's audit trail (admin and auditor), newest first. */
export const auditEvents = (code, limit = 200) => db.from('audit_events').select('id,at,action,table_name,row_id,before,after,reason')
  .eq('institution_code', code).order('at', { ascending: false }).limit(limit);

/** Owner: numbers issued per institution, year and category — counts only, no personal data. */
export const numberingOverview = () => rpc('owner_numbering_overview');
