// Authentication and the signed-in account's status.
import { db, rpc, invoke, EMAIL_DOMAIN } from './client.js';

export const signIn = (uid, password) => db.auth.signInWithPassword({ email: `${uid}@${EMAIL_DOMAIN}`, password });
export const signOut = () => db.auth.signOut();

/** Sign-in on an institution link with a record number (11 digits, or the full 18): the server checks it and returns a session. */
export async function signInWithRecord(link, number, password) {
  const { data, error } = await invoke('record-sign-in', { link, number, password });
  if (error || !data?.access_token) return { error: error || { message: 'invalid credentials' } };
  return db.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
}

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

/** Everything about the signed-in account in one request (migration 0068): restriction, status, person, student and
 *  teacher rows, roles, leadership, institution and security notice. */
export async function bootstrap() {
  const { data, error } = await rpc('my_bootstrap');
  return error ? null : data;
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

/* two-step verification (TOTP: an authenticator app such as Google Authenticator or Microsoft Authenticator) */
export async function assurance() {
  const { data } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  return { needed: data?.nextLevel === 'aal2' && data?.currentLevel !== 'aal2', strong: data?.currentLevel === 'aal2' };
}
export async function mfaFactors() {
  const { data } = await db.auth.mfa.listFactors();
  return data?.all || [];
}
export const mfaEnroll = () => db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `app-${Date.now()}` });
/** Verify a code. If the network address changed between challenge and verify (mobile networks), retry with a new challenge. */
export async function mfaVerify(factorId, code) {
  let result;
  for (let i = 0; i < 5; i++) {
    result = await db.auth.mfa.challengeAndVerify({ factorId, code });
    if (result.error?.code !== 'mfa_ip_address_mismatch') break;
  }
  return result;
}
export const mfaRemove = (factorId) => db.auth.mfa.unenroll({ factorId });
