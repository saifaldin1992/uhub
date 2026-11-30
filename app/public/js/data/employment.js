// Employment records (docs/sis/06): teaching staff, administrative staff and external lecturers — assignments and events.
import { db, rpc } from './client.js';

/** The person's employment records (newest first) with their assignments and status events, and the person's name. */
export async function employmentRecords(personId) {
  const [{ data: person }, { data: recs, error }] = await Promise.all([
    db.from('persons').select('id,full_name,uid').eq('id', personId).maybeSingle(),
    db.from('person_records').select('id,full_number,category,status,issue_reason,end_reason,ended_on,issued_at,previous_record_id')
      .eq('person_id', personId).in('category', [2, 3, 4]).order('issued_at', { ascending: false }),
  ]);
  const ids = (recs || []).map((r) => r.id);
  if (error || !ids.length) return { data: { person, records: [] }, error };
  const [{ data: asg }, { data: ev }] = await Promise.all([
    db.from('employment_assignments').select('id,record_id,unit_id,job_title,academic_rank,position,contract_type,valid_from,valid_to,created_at')
      .in('record_id', ids).order('created_at', { ascending: false }),
    db.from('record_status_events').select('id,record_id,from_status,to_status,event,note,effective_on,decision:decisions(number)')
      .in('record_id', ids).order('id', { ascending: false }),
  ]);
  return { data: { person, records: recs.map((r) => ({ ...r, assignments: (asg || []).filter((a) => a.record_id === r.id),
    events: (ev || []).filter((e) => e.record_id === r.id) })) }, error: null };
}

export const staffChange = (record, c, f = {}) => rpc('sis_staff_change', { p_record: record, p_unit: c.unit || null,
  p_job_title: c.job_title || null, p_rank: c.rank ?? null, p_position: c.position ?? null, p_contract: c.contract || null,
  p_note: f.note || null, p_decision_number: f.number || null, p_decision_date: f.date || null });

export const staffEvent = (record, event, f = {}) => rpc('sis_staff_event', { p_record: record, p_event: event,
  p_note: f.note || null, p_decision_number: f.number || null, p_decision_date: f.date || null });
