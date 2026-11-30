// Damm check digit (H. M. Damm, 2004) — the check digit of the 18-digit number (docs/sis/07-numbering-standard.md).
// Detects every single-digit error and every swap of two adjacent digits. Same table as damm_check() in the database.
const T = [
  [0, 3, 1, 7, 5, 9, 8, 6, 4, 2], [7, 0, 9, 2, 1, 5, 4, 8, 6, 3], [4, 2, 0, 6, 8, 7, 1, 3, 5, 9], [1, 7, 5, 0, 9, 8, 3, 4, 2, 6],
  [6, 1, 2, 3, 0, 4, 5, 9, 7, 8], [3, 6, 7, 4, 2, 0, 9, 5, 8, 1], [5, 8, 6, 9, 7, 2, 0, 1, 3, 4], [8, 9, 4, 5, 3, 6, 2, 0, 1, 7],
  [9, 4, 3, 8, 6, 1, 7, 2, 0, 5], [2, 5, 8, 1, 4, 3, 6, 7, 9, 0],
];

/** The check digit for a string of digits. */
export function dammCheck(digits) {
  let i = 0;
  for (const c of String(digits)) i = T[i][Number(c)];
  return i;
}

/** True when the last digit is the check digit of the others. */
export const dammValid = (digits) => /^\d{2,}$/.test(String(digits)) && dammCheck(digits) === 0;
