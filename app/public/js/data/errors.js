// Browser errors reported to the platform (counted per day and per error; no names, numbers or accounts), and the owner's view.
import { db } from './client.js';

export const reportError = (e) => db.rpc('log_client_error', { p_message: e.message, p_source: e.source || null,
  p_view: e.view || null, p_version: e.version || null, p_inst: e.inst || null });

/** The platform owner: errors of the last days, most frequent first. */
export const recentErrors = (days = 30) => db.from('client_errors').select('*')
  .gte('day', new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)).order('day', { ascending: false })
  .order('count', { ascending: false }).limit(500);
