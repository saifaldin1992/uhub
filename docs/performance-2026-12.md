# Speed and load: plan and results (December 2026)

The platform must stay fast and standing when every Iraqi university uses it every day, including peak days (results,
registration). This file records what was measured, what was changed, and what is left for the owner.

## What made it slow (measured on staging, 1 December 2026)

| Cause | Layer | Effect |
|---|---|---|
| 196 separate files on the sign-in page, re-checked on every visit (`max-age=0`) | front end | 2.4 s sign-in page |
| 11 requests one after another before the first screen (sign-in, then 9 account requests) | front end + server | 9–11 s admin first screen |
| Read rules (RLS) asking "who is this?" once per ROW instead of once per request | database | 7 s, 4 s, 3.5 s for the largest lists |
| Statistics asking "may this person see this category?" once per number | database | 10 s inside the database |
| Lists read whole and searched in the browser | grows with size | a university of 40,000 students would load all of them |

## What was done (all on staging; production only with the owner's approval)

### Phase 1 — biggest effect, lowest risk
- `0068` `my_bootstrap()`: the whole account in one request instead of nine.
- `0069`: the read rules of 20 large tables compute the caller's institutions, courses and students once per request.
  Checked account by account (21 accounts of every role): exactly the same rows before and after (`ops/rls-dryrun-0069.sql`).
  record_status_events 7 s → 0.018 s, audit_log 4 s → 0.006 s, person_records 3.5 s → 0.005 s (inside the database).
- Front end: the grey shape of a page while it loads; a thin bar at the top when a request takes over 300 ms; returning to a
  screen shows its previous copy at once (dimmed, not clickable) while the fresh copy loads; reads that fail for a passing reason
  (429/502/503/504, no network) are tried again after 0.5, 1.5 and 3.5 s with a short note; writes are never repeated.

### Phase 2 — loading the front end
- `npm run build` (`app/scripts/build.js`, esbuild): bundled and minified, each screen its own file loaded when it is opened,
  file names after their content, so browsers keep them a year (`immutable`). The source stays small files, one per screen.
- The service worker reads built files from the device first; the page itself always from the network first.
- Sign-in page: 196 requests → 27. Admin first screen: 9–11 s → about 3.7 s (measured from outside Iraq).

### Phase 3 — large lists
- Students and teachers: search and filters on the server, 100 rows at a time, typing waits 300 ms (`core/paged.js`).
- Institution log: «show more» continues after the last event seen (keyset), never skipping rows.
- Record numbers: a search covers all numbers (before: only the latest 300).
- `0070`: statistics decide the visible categories once. 10 s → 0.05 s inside the database; the same result for 141 accounts.

### Phase 4 — protection
- `0071` + `record-sign-in` v2: password guessing is slowed down. Every number sign-in passes through the server function, so
  Supabase Auth sees the function's address, not the person's. The function counts failures itself in 15-minute windows:
  10 per number, 100 per person's address. Checked on staging: 10 refusals, then «too many attempts».
- `record-sign-in` v3: when Supabase Auth itself refuses for its per-address limit, the person is told the server is busy and the
  attempt is NOT counted as a wrong password (no one is locked out by a busy morning).
- Already in place: join requests (3 per e-mail per day, 200 pending), browser error reports (5,000 per day).
- `ops/load-test.mjs`: the busiest reads at increasing concurrency, on staging only.

### Load test on staging (free plan, 2 December 2026)
The test (`ops/load-test.mjs`) found one more slow spot: the institutions read rule was decided per institution, inside every
sign-in (`my_bootstrap` 1.2 s, 8 per second). `0072` wrote it and three more rules set-wise (identical for all 836 accounts):

| Concurrent users | Before 0072 | After 0072 |
|---|---|---|
| 10 | 14 requests/s, median 0.94 s | 50 requests/s, median 0.16 s |
| 25 | 14 requests/s, median 1.7 s | 123 requests/s, median 0.18 s |
| 50 | 14 requests/s, median 3.5 s | 149 requests/s, median 0.31 s |
| 100 | — | 142 requests/s, median 0.68 s |

No errors at any step. The free plan's database is the limit at about 150 requests per second; a paid compute size raises it.

**Sign-in limit (confirmed):** 40 correct sign-ins in 10 seconds: 33 accepted, then Supabase Auth refused the rest. Every number
sign-in comes from the server function's address, so today only about 30 people can sign in with a number every 5 minutes on
the whole platform. This must be raised before launch (step 1 below).

## For the owner (cannot be done from the code)

1. **Supabase → Authentication → Rate Limits, on staging and on production.** The sign-in limit is per address (30 per 5 minutes
   by default), and every number sign-in comes from the server function's address: confirmed on staging, the 34th sign-in in
   10 seconds was refused. Raise "sign-ups and sign-ins" to its highest value; the function's own limits (0071) protect each
   number and each address.
2. **Paid plan, just before launch**, then a load test on a copy sized like production, and a larger compute size for known peak
   days (results, registration), lowered again afterwards.
3. **Cloudflare** already spreads the static files from places near the user and absorbs attacks on them. The database is a
   separate address (Supabase), protected by the limits above.
