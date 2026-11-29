// Authentication and the signed-in account's status.
import { db, rpc, EMAIL_DOMAIN } from './client.js';

export const signIn = (uid, password) => db.auth.signInWithPassword({ email: `${uid}@${EMAIL_DOMAIN}`, password });
export const signOut = () => db.auth.signOut();

export async function hasSession() {
  const { data } = await db.auth.getSession();
  return Boolean(data.session);
}

/** Changes the password, then clears the "must change password" flag. */
export async function changePassword(password) {
  const { error } = await db.auth.updateUser({ password });
  if (error) return { error };
  await rpc('complete_password_change');
  return { error: null };
}

export async function myRestriction() {
  const { data } = await rpc('my_restriction');
  return data?.[0] || null;
}

/** { uid, must_change_password } of the signed-in account, or null when it is not linked or not allowed. */
export async function myAccountStatus() {
  const { data, error } = await rpc('my_account_status');
  return error || !data?.length ? null : data[0];
}
