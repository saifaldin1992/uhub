// Unified 16-digit numbers.
// Student: YYYY GG UUU FF SSSS C      Staff: 9 YYYY GG UUU FF SSS C      (C = Luhn check digit)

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

/** Groups the digits for display; the stored value never changes. */
export const fmtId = (s) => (s?.[0] === '9'
  ? s.replace(STAFF, '$1 $2 $3 $4 $5 $6 $7')
  : (s || '').replace(STUDENT, '$1 $2 $3 $4 $5 $6'));
