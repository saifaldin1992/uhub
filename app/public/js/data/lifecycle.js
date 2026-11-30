// The life of a student record (docs/sis/06): affiliation history, status events, results, postponement, transfer, ending.
import { db, rpc } from './client.js';

/** A person's student records (newest first) with their academic affiliations and status events. */
export async function studentRecords(personId) {
  const { data: recs, error } = await db.from('person_records')
    .select('id,full_number,record_number,status,issue_reason,end_reason,ended_on,issued_at,previous_record_id')
    .eq('person_id', personId).eq('category', 1).order('issued_at', { ascending: false });
  const ids = (recs || []).map((r) => r.id);
  if (error || !ids.length) return { data: [], error };
  const [{ data: enr }, { data: ev }, { data: grades }] = await Promise.all([
    db.from('academic_enrollments').select('id,record_id,unit_id,department_id,stage,shift,degree,valid_from,valid_to,created_at')
      .in('record_id', ids).order('created_at', { ascending: false }),
    db.from('record_status_events').select('id,record_id,from_status,to_status,event,note,effective_on,decision:decisions(number,decided_on)')
      .in('record_id', ids).order('id', { ascending: false }),
    db.from('grades').select('record_id,score').in('record_id', ids).not('score', 'is', null),
  ]);
  return { data: recs.map((r) => ({ ...r, enrollments: (enr || []).filter((e) => e.record_id === r.id),
    events: (ev || []).filter((e) => e.record_id === r.id), grades: (grades || []).filter((g) => g.record_id === r.id) })),
  error: null };
}

/** Units of the institution (presidency, colleges, institutes, centers, departments). */
export const orgUnits = (code) => db.from('org_units').select('id,code,kind,name_ar,parent_id,legacy_faculty')
  .eq('institution_code', code).is('valid_to', null).order('code');

export const studentEvent = (record, event, f = {}) => rpc('sis_student_event', { p_record: record, p_event: event,
  p_note: f.note || null, p_decision_number: f.number || null, p_decision_date: f.date || null });

export const internalTransfer = (record, unit, department, shift, f = {}) => rpc('sis_internal_transfer', { p_record: record,
  p_unit: unit, p_department: department || null, p_shift: shift || null, p_note: f.note || null,
  p_decision_number: f.number || null, p_decision_date: f.date || null });

export const recordAdmission = (record, channel, year, f = {}) => rpc('sis_record_admission', { p_record: record, p_channel: channel,
  p_academic_year: year || null, p_decision_number: f.number || null, p_decision_date: f.date || null });
