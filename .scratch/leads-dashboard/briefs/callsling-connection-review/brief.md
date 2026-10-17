# Review: CallSling connection page and webhook receiver (leads dashboard, #14)

Repo: this working directory (TanStack Start app on Lovable Cloud / Supabase). The change is in
`.scratch/leads-dashboard/briefs/callsling-connection-review/change.diff` (uncommitted; also
readable in the working tree).

## What it is meant to do

The user decided on 2026-10-17 to start with CallSling's webhook and API key rather than a CSV
import. The change adds:

- A Supabase edge function `callsling-webhook` (public, JWT check off) that accepts a POST only
  when `X-Signature` is the hex HMAC-SHA256 of the raw body under the saved signature key
  (CallSling's guide: https://callsling.com/webhook-document), stores it as received, and
  stores nothing otherwise (401; 503 while no key is saved). GET answers 200 without storing.
- An edge function `callsling-api-check` (signed-in only) that tries the saved API key against
  `POST https://callsling.com/api/all-calls` and records CallSling's own message, never call data.
  Today CallSling answers 403 "server IP is not authorized" to any request (IP allowlist).
- Migration `supabase/migrations/20261017150000_callsling_connection.sql` (already applied to
  the live project): a one-row `callsling_connection` table with RLS on and no policies, read by
  edge functions with the service role; `callsling_deliveries` readable by any signed-in user;
  two security-definer functions callable only by `authenticated`, which set a key and return
  status without ever returning a key.
- A signed-in page `/callsling` showing the webhook address, key forms, the API test result and
  the deliveries list (refreshing every 10 s); the dashboard now uses a shared `AppShell`.

Sign-up is open to anyone by the user's decision; don't report that as a defect, but do report
consequences of it this change creates.

## Review for

Correctness and security defects: signature verification, what gets stored or refused, RLS and
grants, the security-definer functions, secrets leaking to the browser or logs, edge-function
behaviour in Supabase's Deno runtime (imports, env, `verify_jwt` config), and the page's error
handling. Rank findings by severity with file and line. Skip style.
