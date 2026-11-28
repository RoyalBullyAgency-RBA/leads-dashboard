# Shipping to Lovable Cloud

Project `d10e05ce-5eff-497f-84fb-1f769383d290` (the connector needs the full ID), workspace
`23vdM7OWJJYhVySdJ0VB`, database `qvlbxkbnzshkpoogcdil`. The published app is
`https://royal-bully-lead-hub.lovable.app`; `leads-dashboard.lovable.app` and
`royal-bully-leads.lovable.app` are not it.

Read and change the live database with the Lovable connector's `query_database` (no credits). The
Supabase connector can't reach it. `.env` holds only public values and must stay committed.

## Only the code ships on merge

- **Migrations** don't apply themselves. Apply each new file with `query_database`, unchanged and in
  order, then run `npm run check:live-schema`. The merge isn't live until it passes.
- **Edge functions** don't deploy. Lovable's agent deploys the named ones, editing nothing. It costs
  credits, so ask the project owner first. Pull `main` afterwards: Lovable pushes to it. A gateway's
  401 doesn't prove a deploy, and a missing function answers 404 `NOT_FOUND`; check for the
  handler's own response.
- **The published app** doesn't update. Use `deploy_project` with `name: "royal-bully-lead-hub"`, or
  the address changes (no credits).
- **Auth settings** live only in Lovable Cloud's UI; `[auth]` in `supabase/config.toml` reaches only
  a local stack. "Disable sign-up" must be on, or anyone can make an account through the API. The
  published address must be an allowed redirect URL, or invite links land elsewhere. Changing one
  needs the project owner's go-ahead; a merge that changes sign-in isn't done until both are checked.
- **A fix to live rows** goes through `query_database`. Seed migrations stay as they are, because the
  browser tests build their database from them.

## Migrations

- Never edit one that has reached `main`; Lovable may have applied it. Add a new one.
- Write them in `supabase/migrations/`. `drizzle/migrations/`, `supabase/config.toml` and
  `src/integrations/supabase/` are Lovable's generated files.
- Supabase grants every new public table to anon and authenticated, TRUNCATE included, which
  row-level security doesn't cover. Revoke all from `public, anon, authenticated`, then grant
  `authenticated` only what the browser uses.
- A new table needs its own "Staff only" policy (copy `*_staff_only.sql`). A function that runs as
  its owner and that the browser may call checks `is_staff()` itself.
- A table the browser mustn't write or read goes in `READ_ONLY` or `HIDDEN` in
  `scripts/check-migrations.mjs`.

## Checking a timer

Timers are `pg_cron` jobs. Read `cron.job`, then `cron.job_run_details` after the next run, and
`net._http_response` for one that calls a function.
