// Student services: requests and official letters, the student file (discipline, custody, academic actions,
// advisor notes), the academic advisor and tuition instalments (private institutions).
import { db, rpc } from './client.js';

/* requests */
export const myRequests = (personId) => db.from('student_requests').select('*').eq('student_id', personId)
  .order('created_at', { ascending: false });
export const submitRequest = (kind, details) => rpc('submit_student_request', { p_kind: kind, p_details: details });
export const cancelRequest = (id) => rpc('cancel_student_request', { p_id: id });
export const institutionRequests = (code, status) => {
  const q = db.from('student_requests').select('*').eq('institution_code', code).order('created_at', { ascending: false }).limit(300);
  return status ? q.in('status', status) : q;
};
export const decideRequest = (id, status, response) => rpc('decide_student_request', { p_id: id, p_status: status, p_response: response });
export const openRequestsCount = async (code) => (await db.from('student_requests').select('id', { count: 'exact', head: true })
  .eq('institution_code', code).in('status', ['pending', 'in_progress'])).count || 0;

/* student file records: category = discipline | custody | action | advisor_note */
export const records = (personId, category) => {
  const q = db.from('student_records').select('*').eq('student_id', personId).order('on_date', { ascending: false });
  return category ? q.eq('category', category) : q;
};
export const addRecord = (r) => db.from('student_records').insert(r).select();
export const setRecordOpen = (id, open) => db.from('student_records').update({ open }).eq('id', id).select();
export const deleteRecord = (id) => db.from('student_records').delete().eq('id', id).select();

/* academic advisor */
export const myAdvisor = async () => {
  const { data, error } = await rpc('my_advisor');
  return { data: data?.[0] || null, error };
};
export const myAdvisees = () => rpc('my_advisees');
export const advisorOf = async (studentId) => {
  const { data, error } = await db.from('student_advisors').select('advisor_id').eq('student_id', studentId).maybeSingle();
  return { data: data?.advisor_id || null, error };
};
export const setAdvisor = (studentId, advisorId) => rpc('set_student_advisor', { p_student: studentId, p_advisor: advisorId || null });

/* tuition (private institutions) */
export const fees = (personId) => db.from('student_fees').select('*').eq('student_id', personId)
  .order('on_date', { ascending: true });
export const addFee = (f) => db.from('student_fees').insert(f).select();
export const deleteFee = (id) => db.from('student_fees').delete().eq('id', id).select();

/* institution: public (حكومية) or private (أهلية) */
export const setOwnership = (code, ownership) => rpc('admin_set_ownership', { p_inst: code, p_ownership: ownership });
