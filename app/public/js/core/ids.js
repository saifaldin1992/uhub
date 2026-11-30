// Unified 16-digit numbers.
// Current format: institution number (7) | YY | unit (2) | SSSS (9000+ staff) | C — the last 9 digits are the university number.
// Older format:   Student YYYY GG UUU FF SSSS C, Staff 9 YYYY GG UUU FF SSS C. (C = Luhn check digit)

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

export const validUid = (u) => /^\d{16}$/.test(u) && luhn(u.slice(0, 15)) === u[15];

const STAFF = /^(\d)(\d{4})(\d{2})(\d{3})(\d{2})(\d{3})(\d)$/;
const STUDENT = /^(\d{4})(\d{2})(\d{3})(\d{2})(\d{4})(\d)$/;

const UNI = /^(\d{2})(\d{2})(\d{4})(\d)$/;
let homeNumber = '';   // the institution number of the signed-in person (set once after sign-in)
export const setHomeInstitution = (n) => { homeNumber = String(n || '').trim(); };

/** The 9-digit university number of a full number of the person's own institution, grouped; '' for other numbers. */
export const uniNo = (s) => {
  const u = String(s || '').trim();
  return homeNumber && u.length === 16 && u.startsWith(homeNumber) ? u.slice(7).replace(UNI, '$1 $2 $3 $4') : '';
};

/** Groups the digits for display; the stored value never changes. Own institution: the 9-digit university number. */
export const fmtId = (s) => uniNo(s) || (s?.[0] === '9'
  ? s.replace(STAFF, '$1 $2 $3 $4 $5 $6 $7')
  : (s || '').replace(STUDENT, '$1 $2 $3 $4 $5 $6'));

/** The full national number, grouped: institution (7) and university number (9). */
export const fmtNational = (s) => (uniNo(s) ? `${homeNumber} ${uniNo(s)}` : fmtId(s));
