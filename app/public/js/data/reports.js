// Statistics and reports (docs/sis/09): computed on the server, counts only.
import { rpc } from './client.js';

/** The institution's statistics for an academic year (September Y – August Y+1); default: the current one. */
export const stats = (code, year) => rpc('sis_stats', { p_inst: code, p_year: year || null });
/** People with more than one record (admin and auditor). */
export const multiRecordPersons = (code) => rpc('sis_multi_record_persons', { p_inst: code });
/** Owner: institutions by type and governorate, and the number of records and people — no personal data. */
export const platformStats = () => rpc('owner_platform_stats');
