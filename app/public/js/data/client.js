// The ONLY module that knows which backend service is used (today: Supabase).
// Moving to another backend means rewriting the files in js/data/ only; screens never import this file.
import { createClient } from '/vendor/supabase.js';
import { cfg } from '../core/config.js';

export const db = cfg.supabaseUrl
  ? createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true } })
  : null;

export const isConfigured = () => Boolean(db);

// Sign-in identifiers are mapped to synthetic e-mail addresses (an auth detail, not branding):
// changing it would break every existing account.
export const EMAIL_DOMAIN = 'accounts.uhub.example';

/** Calls a server-side database function. Result contract for every data function: { data, error }. */
export const rpc = (name, args) => db.rpc(name, args);

/** Calls a server-side function; returns { data, error } with the server's own error message when it has one. */
export async function invoke(name, body) {
  const { data, error } = await db.functions.invoke(name, { body });
  if (!error) return { data, error: null };
  let message = error.message;
  try { message = (await error.context.json()).error || message; } catch { /* keep the generic message */ }
  return { data: null, error: { message } };
}
