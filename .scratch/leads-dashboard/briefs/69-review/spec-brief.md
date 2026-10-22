# Spec review: ticket #69 (the 15-minute CallSling sync)

Repo: the working directory (leads-dashboard), branch `ticket-69`, one commit on top of `main`
(e7d7e6f). The diff is `git diff main...HEAD`, also saved as
`.scratch/leads-dashboard/briefs/69-review/change.diff`.

Review whether the diff implements its ticket faithfully (a second reviewer covers coding
standards). The spec:

- Ticket #69: `.scratch/leads-dashboard/briefs/69-review/issue-69.json` (title, "What to build",
  acceptance criteria). Its comment of 2026-10-22 (state before this started): the relay works,
  the history is loaded through `store_callsling_api_rows`, `pg_cron` 1.6.4 and `pg_net` 0.20.4
  are available on the live database but not installed, and a merge doesn't deploy edge functions.
- Its parent spec #64: `.scratch/leads-dashboard/briefs/69-review/spec-64.md`, especially "The
  sync module" and "What triggers the sync" under Implementation Decisions, stories 31–36, and
  the sync module's cases under Testing Decisions.
- Facts behind it: `.scratch/leads-dashboard/research/callsling-api-2026-10-20.md` (rate limit,
  error codes, paging) and `callsling-history-2026-10-21.md`. The API's request options are in
  `.scratch/leads-dashboard/research/01-callsling-api-doc.json`.

What the implementer chose, and says so in the code; judge each against the ticket's intent:

- The timer is `pg_cron` + `pg_net` in a migration of its own. Its credential is a one-time
  ticket the database issues per call, not a secret, so nothing is pasted by hand. The ticket's
  "its own secret" wording is for the fallback (a cron on our server), which isn't built.
- The daily read also refreshes `all-campaigns` (a campaign gives a call's time zone), and new
  tracking numbers and companies read by the sync are added to the app's tables by a trigger.
- "Once a day" is once per UTC date. A run starts no request after 90 s.
- The CallSling page's row warns when the last run ended over 45 minutes ago.
- Not in this change: recordings (spec step 5), Health rows (the ticket says "a separate
  effort"), and the live check (a busy test call), which needs the merge, the migrations applied
  and the function deployed.

Report: (a) requirements the spec asked for that are missing or partial; (b) behaviour in the
diff that wasn't asked for (scope creep); (c) requirements that look implemented but where the
implementation looks wrong (look hard at resume, pacing across runs, the lease, ticket
expiry, the time budget against an edge function's limit, and what happens when a run fails
mid-way). Quote the spec line for each finding. Under 400 words. You may run read-only commands
(git, rg, python reading files); don't run the test suites.
