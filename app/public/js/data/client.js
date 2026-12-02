// The ONLY module that knows which backend service is used (today: Supabase).
// Moving to another backend means rewriting the files in js/data/ only; screens never import this file.
import { createClient } from '/vendor/supabase.js';
import { cfg } from '../core/config.js';
import { netFetch } from './net.js';

// The session lock is kept inside this page only. The library's default (a browser-wide lock) waits forever when an older
// copy of the page, left open in the background (an app's built-in browser keeps it), still holds it: the platform then
// stays on «جارٍ التحميل» without sending a single request.
const queues = new Map();
async function pageLock(name, _timeout, fn) {
  const before = queues.get(name) || Promise.resolve();
  let release;
  const mine = new Promise((r) => { release = r; });
  queues.set(name, before.then(() => mine));
  await before;
  try { return await fn(); } finally { release(); }
}

export const db = cfg.supabaseUrl
  ? createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, lock: pageLock }, global: { fetch: netFetch } })
  : null;

export const isConfigured = () => Boolean(db);

// Sign-in identifiers are mapped to synthetic e-mail addresses (an auth detail, not branding):
// changing it would break every existing account.
export const EMAIL_DOMAIN = 'accounts.uhub.example';

/** Calls a server-side database function. Result contract for every data function: { data, error }. */
export const rpc = (name, args) => db.rpc(name, args);

/** Reads every row of a query in pages (the server returns at most 1000 rows per request).
 *  `make` builds a fresh query each time; returns { data, error } like any other call. */
export async function fetchAll(make, page = 1000) {
  const rows = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await make().range(from, from + page - 1);
    if (error) return { data: rows, error };
    rows.push(...(data || []));
    if (!data || data.length < page) return { data: rows, error: null };
  }
}

/** Splits a long list of ids into chunks, so a request URL never grows past the server's limit. */
export const chunks = (list, size = 150) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Calls a server-side function; returns { data, error } with the server's own error message when it has one. */
export async function invoke(name, body) {
  const { data, error } = await db.functions.invoke(name, { body });
  if (!error) return { data, error: null };
  let message = error.message;
  try { message = (await error.context.json()).error || message; } catch { /* keep the generic message */ }
  return { data: null, error: { message } };
}
