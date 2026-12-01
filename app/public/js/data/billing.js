// Plans, subscriptions and payments.
import { db, rpc } from './client.js';

/* plans */
export const plans = (cols = '*') => db.from('plans').select(cols).order('code');
export const planByCode = (code) => db.from('plans').select('name,max_students,max_teachers').eq('code', code).maybeSingle();
export const upsertPlan = (p) => rpc('owner_upsert_plan', {
  p_code: p.code, p_name: p.name, p_max_students: p.maxStudents, p_max_teachers: p.maxTeachers, p_price: p.price, p_active: p.active,
});

/* subscriptions */
export const subscriptionOf = (code) => db.from('subscriptions')
  .select('plan_code,status,starts_on,ends_on,plan:plans(name,max_students,max_teachers)').eq('institution_code', code).maybeSingle();
export const setSubscription = (code, s) => rpc('owner_set_subscription', {
  p_code: code, p_plan: s.plan, p_status: s.status, p_starts: s.starts, p_ends: s.ends, p_notes: s.notes,
});
export const applySubscriptionPolicy = () => rpc('owner_apply_subscription_policy');

/* payments (never deleted; a wrong entry is voided with a reason) */
export function payments(code = null) {
  let q = db.from('payments').select('*').order('paid_on', { ascending: false }).order('created_at', { ascending: false });
  if (code) q = q.eq('institution_code', code);
  return q.limit(500);
}
export const recordPayment = (p) => rpc('owner_record_payment', {
  p_code: p.code, p_amount: p.amount, p_paid_on: p.paidOn, p_method: p.method, p_reference: p.reference, p_notes: p.notes,
});
export const paymentById = (id) => db.from('payments').select('*').eq('id', id).maybeSingle();
export const voidPayment = (id, reason) => rpc('owner_void_payment', { p_id: id, p_reason: reason });
