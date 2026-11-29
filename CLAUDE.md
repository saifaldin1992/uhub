# uhub — instructions for Claude sessions

## Release rule (from the project owner, mandatory)
- **Never deploy to production without the owner's explicit approval in the conversation.**
  This covers both the app (moving the `production` branch, or a manual production run) and the
  production database (`uhub-production`, Supabase project `pgjfjxscjfzmpqwtshkj`).
- Order for every change:
  1. Apply the migration to staging (`uhub-staging`, project `aszkcsuxfdhxrmsrvawn`) and deploy the app
     to staging (push to `main` deploys automatically). Run the tests.
  2. Send the owner a summary of the changes and the staging link
     https://uhub-staging.uhubwaw.workers.dev, then **stop and wait**.
  3. Only after the owner approves: back up production, apply the same migration to production,
     then release the app with `git push origin <tested-sha>:production`.
- Approval for one release does not carry over to the next one.
- **Links:** after every change deployed to staging, give the owner the staging link
  https://uhub-staging.uhubwaw.workers.dev ; after every production deploy, give the production link
  https://uhub-production.uhubwaw.workers.dev .
- Edge Functions (`supabase/functions/`) follow the same order: staging first, production after approval.

## Code standards (mandatory)
- Read `docs/architecture.md` and `docs/standards.md` before changing code; the plan is in `docs/roadmap.md`.
- Small files: max 200 lines per JS/CSS file, 160 chars per line, one responsibility per file, one screen per file
  in `app/public/js/features/`. `node app/scripts/check-standards.js` enforces this and runs in every deploy.
- Brand identity lives only in `app/public/brand/` (name, logo, brand colors). No literal colors outside
  `css/tokens.css` and `brand/theme.css`; no brand name in code.
- Layers: only `js/data/` talks to the backend (Supabase); screens call `js/data/` functions returning `{ data, error }`.
  `core` imports nothing above it; `shell` never imports `app` or `features`. Developer guide: `CONTRIBUTING.md`.

## Database changes
- Every change is a new numbered file in `migrations/`; never edit an applied file.
- Changes must stay compatible with the previous app version (add first, remove later), so updates do not
  stop the app. See `migrations/README.md`.

## Secrets
- Never write secrets, passwords or service keys into the repo or the chat. The Supabase keys in
  `app/wrangler.toml` are publishable (public by design).
- The owner speaks Arabic: reply in Arabic.
