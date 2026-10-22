# Review: CallSling keys moved from a database row to Lovable Cloud secrets

Repo: leads-dashboard (TanStack Start app on Lovable Cloud / Supabase). The change is in
`.scratch/leads-dashboard/briefs/callsling-secrets-review/change.diff`, against HEAD.

What the user asked for (2026-10-18): the CallSling signature key and API key are app-wide, so
they should be Lovable Cloud secrets (environment variables for the edge functions), not values
any signed-in user can set from the app. The `/callsling` page shows each key masked (first and
last four characters, middle hidden), and shows whether CallSling has reached the webhook address.

Before: keys lived in `public.callsling_connection` (no browser read access) and were set through
the `set_callsling_key` RPC by any authenticated user. A prior review flagged that as a P1, since
sign-up is open.

After:
- `callsling-webhook` and `callsling-api-check` read `CALLSLING_SIGNATURE_KEY` / `CALLSLING_API_KEY`
  via `Deno.env`.
- New `callsling-keys` function (signed-in users only) returns masked hints only.
- Migration drops the key columns and `set_callsling_key`, adds `api_checked_key_hint`, and
  recreates `callsling_connection_status`.
- The page drops the key forms, shows hints, marks an API test of an older key as stale, and
  shows "reached" from the newest stored delivery.

Rollout plan: the user sets both secrets in Lovable first, then the commit is pushed (Lovable
deploys the functions), then the migration is applied to the live database.

Review for correctness, security (can a full key reach the browser or logs; is the auth check on
the new function sound), migration safety and ordering against the rollout plan, and any
regression in the webhook path. Rank findings by severity with file and line.
