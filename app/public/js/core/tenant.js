// The institution link the app was opened from: /<link name> or /<institution number>. Pure, no data access.
// On an institution link, people sign in with their 9-digit university number; the 7-digit institution number
// in front of it completes their 16-digit national number.

/** The link segment of the current address, or null on the platform's own address. */
export function linkFromPath(path = location.pathname) {
  const m = /^\/([a-z0-9][a-z0-9-]{2,29})\/?$/i.exec(path);
  return m ? m[1].toLowerCase() : null;
}

/** The full 16-digit number from what the person typed: 9 digits on an institution link, or all 16. */
export function fullNumber(typed, institutionNumber) {
  const digits = String(typed || '').replace(/\D/g, '');
  if (digits.length === 9 && institutionNumber) return String(institutionNumber).trim() + digits;
  return digits;
}

/** The university number (last 9 digits) when the full number belongs to the given institution, else the full number. */
export function universityNumber(uid, institutionNumber) {
  const u = String(uid || '').trim();
  const n = String(institutionNumber || '').trim();
  return n && u.length === 16 && u.startsWith(n) ? u.slice(7) : u;
}

/** The address of an institution's sign-in page. */
export const institutionLink = (inst) => `${location.origin}/${inst.slug || String(inst.number).trim()}`;
