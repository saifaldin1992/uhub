import { dammValid } from './damm.js';

// Person numbers.
// Standard (docs/sis/07): 18 digits = institution number (7) + record number (11: year 4, category 1, sequence 5, Damm check 1).
// Earlier staging formats (16 digits, Luhn): institution (7) | YY | unit | SSSS | C, or YYYY GG UUU FF SSSS C / 9 YYYY GG UUU FF SSS C.

export function luhn(payload) {
  let sum = 0;
  let double = true;
  for (let i = payload.length - 1; i >= 0; i--) {
    let d = Number(payload[i]);
    if (double) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    double = !double;
  }
  return String((10 - (sum % 10)) % 10);
}

export const validUid = (u) => (/^\d{16}$/.test(u) && luhn(u.slice(0, 15)) === u[15]) || (/^\d{18}$/.test(u) && dammValid(u));

const STAFF = /^(\d)(\d{4})(\d{2})(\d{3})(\d{2})(\d{3})(\d)$/;
const STUDENT = /^(\d{4})(\d{2})(\d{3})(\d{2})(\d{4})(\d)$/;

const UNI = /^(\d{2})(\d{2})(\d{4})(\d)$/;
const RECORD = /^(\d{4})(\d)(\d{5})(\d)$/;
let homeNumber = '';   // the institution number of the signed-in person (set once after sign-in)
export const setHomeInstitution = (n) => { homeNumber = String(n || '').trim(); };

/** The number a person signs in with inside their own institution, grouped: the 11-digit record number of an 18-digit
 *  number (or the 9-digit number of the earlier 16-digit format); '' for numbers of other institutions. */
export const uniNo = (s) => {
  const u = String(s || '').trim();
  if (!homeNumber || !u.startsWith(homeNumber)) return '';
  if (u.length === 18) return u.slice(7).replace(RECORD, '$1 $2 $3 $4');
  return u.length === 16 ? u.slice(7).replace(UNI, '$1 $2 $3 $4') : '';
};

const fmt18 = (s) => (String(s || '').trim().length === 18 ? `${s.slice(0, 7)} ${s.slice(7).replace(RECORD, '$1 $2 $3 $4')}` : '');

/** Groups the digits for display; the stored value never changes. Own institution: the number used to sign in. */
export const fmtId = (s) => uniNo(s) || fmt18(s) || (s?.[0] === '9'
  ? s.replace(STAFF, '$1 $2 $3 $4 $5 $6 $7')
  : (s || '').replace(STUDENT, '$1 $2 $3 $4 $5 $6'));

/** The full national number, grouped: institution (7) and university number (9). */
export const fmtNational = (s) => (uniNo(s) ? `${homeNumber} ${uniNo(s)}` : fmtId(s));
