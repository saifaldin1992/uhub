// Unit test of the numbering standard's check digit (no browser, no database). Run: node tests/unit-numbering.js
// The fixtures were computed by damm_check() in the staging database, so a pass proves both sides agree.
(async () => {
  const { dammCheck, dammValid } = await import('../public/js/core/damm.js');
  const fixtures = [['572', 4], ['10100012026100001', 4], ['12345672026100482', 7], ['50200132031300007', 5],
    ['00000000000000000', 0], ['99999999999999999', 9], ['31801232028200450', 3]];
  const results = [];
  const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  check('agrees with the database on every fixture', fixtures.every(([s, c]) => dammCheck(s) === c));
  check('mandatory vector: 5724 valid, 5742 and 5274 invalid', dammValid('5724') && !dammValid('5742') && !dammValid('5274'));
  let missed = 0;
  for (let n = 0; n < 20000; n++) {
    const body = Array.from({ length: 17 }, () => Math.floor(Math.random() * 10)).join('');
    const full = body + dammCheck(body);
    const k = Math.floor(Math.random() * 18);
    const typo = full.slice(0, k) + ((Number(full[k]) + 1 + Math.floor(Math.random() * 9)) % 10) + full.slice(k + 1);
    if (dammValid(typo)) missed++;
    const j = Math.floor(Math.random() * 17);
    if (full[j] !== full[j + 1] && dammValid(full.slice(0, j) + full[j + 1] + full[j] + full.slice(j + 2))) missed++;
  }
  check('catches every single-digit typo and adjacent swap in 20,000 random 18-digit numbers', missed === 0);
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
  process.exit(results.every((r) => r.startsWith('PASS')) ? 0 : 1);
})();
