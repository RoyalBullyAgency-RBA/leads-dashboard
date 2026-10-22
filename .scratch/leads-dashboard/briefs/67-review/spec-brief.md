# Spec review: ticket #67 (CallSling companies keyed by company ID)

Repo: the working directory (leads-dashboard), branch `ticket-67`, one commit on top of `main`
(2c59227). The diff is `git diff main...HEAD`, also saved as
`.scratch/leads-dashboard/briefs/67-review/change.diff`.

Review whether the diff implements its ticket faithfully (a second reviewer covers coding
standards). The spec:

- Ticket #67: `.scratch/leads-dashboard/briefs/67-review/issue-67.json` (title, "What to build",
  acceptance criteria).
- Its parent spec #64: `.scratch/leads-dashboard/briefs/67-review/spec-64.md`, especially
  "Companies keyed by CallSling's company ID" under Implementation Decisions, and stories 27–30.
- Facts behind it: `.scratch/leads-dashboard/research/callsling-history-2026-10-21.md`. The raw
  history copy is in `.scratch/leads-dashboard/callsling-history-2026-10-21/server/`
  (`all-companies/`, `all-campaigns/`, `tracking-numbers/` page-001.json). It holds customer
  data: quote no caller numbers or names in your reply. Company names, company/campaign IDs and
  tracking numbers are fine to quote.

The implementer departed from the ticket's wording in one place on purpose, and says so in the
migration's header: existing rows get their company ID by campaign ID (from `all-campaigns`),
not by exact company name, and an unmatched row stops the migration instead of being flagged on
the page with a `needs-info` issue. Judge whether that still meets the ticket's intent.

Also check the migration's data against the history copy (every company, campaign→company pair
and tracking number→company pair it hard-codes), and that webhook calls still route to the same
Clients as before.

Report: (a) requirements the spec asked for that are missing or partial; (b) behaviour in the
diff that wasn't asked for (scope creep); (c) requirements that look implemented but where the
implementation looks wrong. Quote the spec line for each finding. Under 400 words. You may run
read-only commands (git, rg, python reading files); don't run the test suites.
