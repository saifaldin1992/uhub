// Runtime configuration (served by the worker at /config.js) and the Supabase client.
// All data access goes through the signed-in user's session, so row level security checks every read and write.
import { createClient } from '/vendor/supabase.js';

export const cfg = window.UHUB_CONFIG || {};
export const sb = cfg.supabaseUrl
  ? createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true } })
  : null;

// Sign-in identifiers are mapped to synthetic e-mail addresses. This is an auth detail, not branding:
// changing it would break every existing account.
export const EMAIL_DOMAIN = 'accounts.uhub.example';
