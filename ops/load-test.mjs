// Load test of the platform's busiest reads, on STAGING only (never production without the owner's approval and a paid plan):
// virtual users repeat what students, teachers and the institution office read most (the account at sign-in, a page of the
// students list, the statistics, a student's own grades and timetable), in steps of increasing concurrency, and the script reports
// for each step the requests per second, the response times (median, 95th percentile) and the errors.
// Usage: node ops/load-test.mjs <accounts.json> [steps=10,25,50] [seconds per step=30]
//   accounts.json: {"admin":"...","teacher":"...","student":"..."} STAGING test passwords (never commit that file).
//   From a network that needs a proxy: NODE_USE_ENV_PROXY=1 node ops/load-test.mjs ...
// Stops a step early if more than 20% of its requests fail, so the test itself never floods the server.
import fs from 'node:fs';

const URL_ = 'https://aszkcsuxfdhxrmsrvawn.supabase.co';
const toml = fs.readFileSync(new URL('../app/wrangler.toml', import.meta.url), 'utf8');
const KEY = toml.split('[env.production')[0].match(/SUPABASE_PUBLISHABLE_KEY\s*=\s*"([^"]+)"/)[1];
const PW = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const STEPS = (process.argv[3] || '10,25,50').split(',').map(Number);
const SECONDS = Number(process.argv[4] || 30);
const ACCOUNTS = { admin: '101000120263000012', teacher: '101000120262000018', student: '101000120261002012' };
const INST = '022';

async function signIn(who) {
  const res = await fetch(`${URL_}/functions/v1/record-sign-in`, {
    method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ link: ACCOUNTS[who].slice(0, 7), number: ACCOUNTS[who], password: PW[who] }),   // link: the institution's number
  });
  const body = await res.json();
  if (!body.access_token) throw new Error(`sign-in failed for ${who}: ${body.error || res.status}`);
  return body.access_token;
}

const rest = (token, path, init = {}) => fetch(`${URL_}/rest/v1/${path}`, {
  ...init, headers: { apikey: KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) },
});
const rpc = (token, name, args = {}) => rest(token, `rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });

// what each kind of person reads, with the share of the traffic it stands for (students are by far the most)
const MIX = [
  ['student', 0.6, (t) => rpc(t, 'my_bootstrap')],
  ['student', 0.2, (t) => rest(t, 'grades?select=course_id,semester,score,published&limit=200')],
  ['teacher', 0.1, (t) => rest(t, 'courses?select=*&limit=100')],
  ['admin', 0.07, (t) => rest(t, `students?select=*,person:persons!person_id!inner(id,uid,full_name)&institution_code=eq.${INST}`
    + '&order=person(full_name),person_id&limit=100', { headers: { prefer: 'count=exact' } })],
  ['admin', 0.03, (t) => rpc(t, 'sis_stats', { p_inst: INST })],
];

const pick = () => { let r = Math.random(); for (const m of MIX) { if ((r -= m[1]) <= 0) return m; } return MIX[0]; };
const pct = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);

async function step(users, tokens, seconds = SECONDS) {
  const times = []; let errors = 0; let done = 0; const end = Date.now() + seconds * 1000; const codes = {};
  const user = async () => {
    while (Date.now() < end && !(done > 50 && errors / done > 0.2)) {
      const [who, , call] = pick(); const t0 = performance.now();
      try {
        const res = await call(tokens[who]); await res.arrayBuffer();
        if (!res.ok) { errors += 1; codes[res.status] = (codes[res.status] || 0) + 1; }
      } catch { errors += 1; codes.network = (codes.network || 0) + 1; }
      times.push(performance.now() - t0); done += 1;
    }
  };
  const t0 = Date.now();
  await Promise.all(Array.from({ length: users }, user));
  times.sort((a, b) => a - b);
  const secs = (Date.now() - t0) / 1000;
  return { users, requests: done, per_second: Math.round(done / secs), median_ms: Math.round(pct(times, 0.5)),
    p95_ms: Math.round(pct(times, 0.95)), errors, error_codes: codes };
}

const tokens = Object.fromEntries(await Promise.all(Object.keys(ACCOUNTS).map(async (w) => [w, await signIn(w)])));
if (process.env.EACH) {   // each kind of request alone, 10 users for 10 seconds: which one limits the rest
  for (const m of MIX) {
    const only = MIX.splice(0, MIX.length, [m[0], 1, m[2]]);
    console.log(m[2].toString().slice(10, 70), JSON.stringify(await step(10, tokens, 10)));
    MIX.splice(0, MIX.length, ...only);
  }
} else for (const users of STEPS) console.log(JSON.stringify(await step(users, tokens)));
