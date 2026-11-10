# Shipping to Lovable Cloud

How a change on `main` reaches the live app, and when a merge counts as done.

## IDs for the Lovable connector

Project `d10e05ce-5eff-497f-84fb-1f769383d290`, workspace `23vdM7OWJJYhVySdJ0VB`. The connector's
tools need the full project ID; `d10e05ce` alone returns `project_not_found`.

The published app is at `https://royal-bully-lead-hub.lovable.app` (2026-10-22, #69).
`leads-dashboard.lovable.app` and `royal-bully-leads.lovable.app` are not it.

## Code and database changes ship separately

- **Code** syncs on its own: a push to `main` reaches Lovable's project `d10e05ce`, which rebuilds.
- **Database changes** (`supabase/migrations/*.sql`) don't apply themselves. On 2026-10-18 the four
  migrations merged in #33 were still missing from the live database an hour later, with no
  approval prompt shown. Lovable applied them only when asked in its chat. The prompt that worked
  named each file in order, and asked for the files to be applied unchanged and for no code to be
  edited (commit `233c00c`).
- **Apply them with the connector's `query_database` instead** (Stefan, 2026-10-21): it runs each
  file's SQL unchanged, in order, and spends no credits. Lovable then has no record of them under
  `drizzle/` or in `drizzle.__drizzle_migrations`, and doesn't regenerate `types.ts`; the app
  doesn't depend on either. #61 and #62 were applied this way.
- **Edge functions don't deploy on merge either** (#68, 2026-10-22): with Lovable already at the
  merge commit, the new `callsling-history-load` answered 404. Lovable deployed it when asked in
  its chat to deploy the named functions unchanged and edit nothing (0.7 credits, Stefan's
  go-ahead). Check a new or changed function after merging: without a signed-in user, a deployed
  one answers its own 401 "Sign in first", and a missing one answers 404 `NOT_FOUND`.
- **The published app doesn't update on merge either** (#69, 2026-10-22): after the merge it still
  served the build before it. The connector's `deploy_project`, with `name:
"royal-bully-lead-hub"` so the address stays, published the latest build (no credits). The
  response's `x-deployment-id` header names the deployment serving.
- **A fix to live rows** goes straight through the connector's `query_database` (2026-10-18:
  clearing Art Electric & HVAC's flag once Stefan answered it). Seed migrations stay as they are,
  since the browser tests build their database from them.
- **Lovable records applied migrations under `drizzle/migrations/`.** When it applies one, it copies
  the file there (on 2026-10-18 the copies were byte-identical to ours), adds a snapshot and journal
  entry, regenerates `src/integrations/supabase/types.ts`, and pushes all of it to `main`. That
  folder is Lovable's record of what ran; write new migrations in `supabase/migrations/` as before.
- Asking Lovable spends Stefan's credits and needs his signed-in browser, so it is his step, or an
  agent's with his go-ahead and `@browser`. Ask for it in the same message that reports the merge,
  and pull `main` afterwards, since Lovable's push changes `bun.lock` and `package.json`.

## A merge is done when the live check passes

After any merge that adds a migration, run `npm run check:live-schema`. It reads every table the
migrations create through the public API (read-only) and names any table that isn't live yet, or
whose answer doesn't show either way (an invalid key, an error page).
Report the merge as done only once it passes. Until then, report it as merged but not live.

## The CallSling sync's timer

- `*_callsling_sync_timer.sql` (#69) installs `pg_cron` and `pg_net` and schedules the job
  `callsling-sync` every 15 minutes. The job calls the `callsling-sync` function with a one-time
  ticket the database issues, so there is no secret to set. Apply the file through
  `query_database` like any migration.
- The function is new, so ask Lovable to deploy it too. Deployed, it answers a request without a
  ticket with its own 401 "Only the sync's timer may start it"; missing, it answers 404.
- Check it with `query_database`: `select jobname, schedule, active from cron.job`, then, after a
  quarter hour, `select status, return_message, start_time from cron.job_run_details order by
start_time desc limit 5` and `select status_code, content from net._http_response order by
created desc limit 5`. Health's "15-minute sync" row shows each run's result.
- Lovable Cloud allowed both extensions when the file was applied on 2026-10-22, and the first
  run (11:30 UTC) succeeded. Spec #64's fallback, a cron on our server calling the function with
  a secret of its own, wasn't needed and isn't built.

## The recordings download step

- `*_callsling_recordings.sql` (#71) adds the recordings queue, queues every call already held
  that has a recording link (about 1,200), and makes the private bucket `callsling-recordings`
  with a read policy for signed-in users. `*_callsling_recordings_timer.sql` schedules the job
  `callsling-recordings` every 5 minutes, with a ticket from the sync's tickets. Apply both
  through `query_database`, in order.
- `callsling-recordings` is a new function, so ask Lovable to deploy it. Deployed, it answers a
  request without a ticket with its own 401 "Only the recordings timer may start it".
- It doesn't go through the relay: a recording page answered Lovable Cloud directly on
  2026-10-22 (from `net.http_get`), and the audio is on CallSling's S3 bucket.
- Check it with `query_database`: `select count(*) filter (where stored_at is not null) as kept,
count(*) filter (where last_error is not null and stored_at is null) as failing, count(*) from
public.callsling_recordings`, and `select status_code, content from net._http_response order
by created desc limit 5` for each run's result. A run keeps about 50 recordings, so the history
  is in within a few hours, about 1.7 GB in the bucket.
- `*_callsling_recordings_gone.sql` (#99) marks gone the recordings CallSling no longer has (the 17
  that had answered 404 on every try, 2026-10-23), skips them when handing recordings out, and adds
  `record_callsling_recordings_health()`, Health's recordings row. Apply it through
  `query_database`, then ask Lovable to redeploy `callsling-recordings` unchanged: the old one
  still runs against it, but neither marks a recording gone nor records the row. Check with
  `select count(*) from public.callsling_recordings where gone_at is not null` (17), and after 5
  minutes `select status, message from public.health where key = 'recordings'`.

## The CallSling fill-in

- `*_callsling_fill_in.sql` (#157) adds a tracking number's company as Not assigned when the
  sync stores the number, and `fill_in_callsling_numbers_and_companies()`, which adds any number
  or company the triggers missed from the stored deliveries and API rows. The file runs it once.
  `*_callsling_fill_in_timer.sql` schedules it as the job `callsling-fill-in` at 7 past every
  hour, straight in SQL: no function to deploy, no ticket. Apply both through `query_database`,
  in order.
- Check it with `query_database`: `select jobname, schedule, active from cron.job where jobname
= 'callsling-fill-in'`, then after the hour `select status, return_message from
cron.job_run_details where command like '%fill_in_callsling%' order by start_time desc limit
3`. A run that finds nothing returns 0.

## Migrations

- `npm run check:migrations` applies every migration to a throwaway Postgres and checks the rules
  listed at the top of `scripts/check-migrations.mjs`, among them:
  - every public table has row-level security;
  - the anon role can do nothing, through a grant to PUBLIC included;
  - `authenticated` may TRUNCATE no public table (#84), and may DELETE none but
    `client_contacts`, whose policy limits it to Own email and Own phone (#108);
  - a CallSling delivery is always stored, whatever its payload.

  CI runs it on every push.

- Supabase grants every new public table to anon and authenticated, TRUNCATE included, and
  row-level security doesn't cover TRUNCATE. So a new table's migration revokes all from
  `public, anon, authenticated`, then grants `authenticated` only what the browser uses.
- A migration that has reached `main` is never edited, because Lovable may have applied it. Change
  it with a new migration. A migration that exists only on an unmerged branch may still be edited in
  place.

## Health

- `*_health.sql` (#96) adds the Health table, its change log, `record_health()` (every writer's
  one way in) and `check_callsling_health()`, the database's own check of the sync, webhook and
  refused-deliveries rows. `*_health_timer.sql` schedules it as the job `health-check` every 5
  minutes, straight in SQL: no function to deploy, no ticket. Apply both through
  `query_database`, in order.
- Check it with `query_database`: `select jobname, schedule, active from cron.job`, then, after 5
  minutes, `select key, status, message, checked_at from public.health` and `select * from
public.health_changes order by id desc limit 10`.
- Until the sync, the recordings step and "Check now" record their rows (#98, #99, #100, each a
  function Lovable must deploy), the page shows those rows as "Not checked yet".
- The sync records the CallSling chain and the signature-key row at the end of each run (#98).
  Apply `*_health_sync_cause.sql` through `query_database`, then ask Lovable to redeploy
  `callsling-sync` unchanged. Deployed, it still answers a request without a ticket with its 401;
  within 15 minutes `select key, status from public.health where key in ('server', 'api-key',
'signature-key')` has rows.

## The Facade email copy

- `*_facade_email_copies.sql` (#200) adds the copies table, the intake's last refusal, the
  functions the intake writes through, Health's `facade-email`/`copy` row (recorded once by the
  file itself) and the private bucket `facade-email-copies` for copies over 1 MiB.
  `*_facade_email_copies_timer.sql` schedules `facade-email-health` every 5 minutes, straight in
  SQL: no function to deploy, no ticket. Apply both through `query_database`, in order.
- `facade-email-copy` is a new function, so ask Lovable to deploy it. Deployed, it answers a `GET`
  with its own 405 "Only POST is accepted"; missing, 404.
- **Stefan sets the Lovable Cloud secret `FACADE_EMAIL_COPY_SECRET`**; until then every copy is
  refused with 503. The value is the servers' shared secret (`facade-email/README.md`).
- Check it with `query_database`: `select status, message from public.health where system =
'facade-email'`, and `select jobname, schedule, active from cron.job where jobname =
'facade-email-health'`.
