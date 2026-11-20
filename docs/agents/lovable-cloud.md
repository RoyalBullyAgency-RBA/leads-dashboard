# Shipping to Lovable Cloud

How a change on `main` reaches the live app, and when a merge counts as done.

## IDs for the Lovable connector

Project `d10e05ce-5eff-497f-84fb-1f769383d290`, workspace `23vdM7OWJJYhVySdJ0VB`. The connector's
tools need the full project ID; `d10e05ce` alone returns `project_not_found`.

The published app is at `https://royal-bully-lead-hub.lovable.app`. `leads-dashboard.lovable.app`
and `royal-bully-leads.lovable.app` are not it.

## Only the code ships on merge

A push to `main` reaches Lovable's project, which rebuilds. Everything else is a step after the
merge:

- **Migrations** (`supabase/migrations/*.sql`) don't apply themselves. Apply each new file with the
  connector's `query_database`, unchanged and in order; it spends no credits. Lovable then has no
  record of them under `drizzle/` and doesn't regenerate `types.ts`; the app depends on neither.
- **Edge functions** don't deploy on merge. Ask Lovable's agent (its chat, or the connector's
  `send_message`) to deploy the named functions unchanged and edit nothing. That spends the
  workspace's credits, so it needs the project owner's go-ahead; ask for it in the same message
  that reports the merge, and pull `main` afterwards, since Lovable's push changes `bun.lock` and `package.json`.
  Check a new or changed function with the method and response its handler defines: for example,
  `callsling-webhook` answers GET with 200 `CallSling webhook receiver`, while `callsling-sync` and
  `callsling-recordings` reject a POST without a ticket with their own 401. A gateway's 401 alone
  doesn't prove deployment; a missing function answers 404 `NOT_FOUND`.
- **The published app** doesn't update on merge. The connector's `deploy_project`, with `name:
"royal-bully-lead-hub"` so the address stays, publishes the latest build (no credits). The
  response's `x-deployment-id` header names the deployment serving.
- **A fix to live rows** goes straight through `query_database`. Seed migrations stay as they are,
  since the browser tests build their database from them.
- **Auth settings** don't ship with the code either. They live in Lovable Cloud's UI (Cloud tab,
  Users, Auth settings), not in the repo: `supabase/config.toml` is Lovable's generated file, which
  it reads only for function settings, and an `[auth]` block there reaches only a local Supabase
  stack. Sign-up must be off there ("Disable sign-up"): the app has no sign-up and only staff make
  accounts (#241), but while the setting is on anyone can still make one by calling Auth's sign-up
  API directly. Staff-add's invites and `createUser` work with it off. The published address must
  be in the allowed redirect URLs (Advanced), or the invite's link lands elsewhere. A merge that
  changes how accounts are made or sign in isn't done until these are checked; changing one needs
  the project owner's go-ahead.
- **When Lovable applies a migration itself**, it copies the file into `drizzle/migrations/`, adds
  a snapshot and journal entry, regenerates `src/integrations/supabase/types.ts`, and pushes all of
  it to `main`. That folder is Lovable's record of what ran; write new migrations in
  `supabase/migrations/`.

## A merge is done when the live check passes

After any merge that adds a migration, run `npm run check:live-schema`. It reads every table the
migrations create through the public API (read-only) and names any table that isn't live yet, or
whose answer doesn't show either way (an invalid key, an error page).
Report the merge as done only once it passes. Until then, report it as merged but not live.

## Checking a timer

The timers are `pg_cron` jobs. Check one with `query_database`: `select jobname, schedule, active
from cron.job`, then after its next run `select status, return_message, start_time from
cron.job_run_details order by start_time desc limit 5`, and for a job that calls a function
`select status_code, content from net._http_response order by created desc limit 5`.

## Migrations

- `npm run check:migrations` applies every migration to a throwaway Postgres and checks the rules
  listed at the top of `scripts/check-migrations.mjs`, among them:
  - every public table has row-level security;
  - the anon role can do nothing, through a grant to PUBLIC included;
  - `authenticated` may TRUNCATE no public table (#84), and may DELETE none but
    `client_contacts`, whose policy limits it to Own email and Own phone (#108), and
    `client_domains`, a Client's domains (#111);
  - a CallSling delivery is always stored, whatever its payload;
  - Royal Bully staff only (#241): every public table has a restrictive policy letting through
    only `public.is_staff()`, and a signed-in account not on the staff list reads and writes
    nothing. A new table's migration adds its own "Staff only" policy
    (`*_staff_only.sql` shows it), and a function that runs as its owner and that the browser
    may call checks `is_staff()` itself.

  CI runs it on pushes to `main` and on pull requests.

- Supabase grants every new public table to anon and authenticated, TRUNCATE included, and
  row-level security doesn't cover TRUNCATE. So a new table's migration revokes all from
  `public, anon, authenticated`, then grants `authenticated` only what the browser uses.
- A migration that has reached `main` is never edited, because Lovable may have applied it. Change
  it with a new migration. A migration that exists only on an unmerged branch may still be edited in
  place.
