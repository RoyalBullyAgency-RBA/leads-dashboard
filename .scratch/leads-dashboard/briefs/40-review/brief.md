# Review: spec #40, CallSling CSV import (branch `callsling-import`, draft PR #46)

Review the change against `main`: `git diff origin/main...origin/callsling-import` (also saved as
`.scratch/leads-dashboard/briefs/40-review/change.diff`). The spec is GitHub issue #40 and its
tickets #42, #43, #44 (`gh issue view <n>`). Repo rules: AGENTS.md, GLOSSARY.md,
docs/agents/lovable-cloud.md.

Find defects that matter: wrong behaviour against the spec, data that can be lost or counted
twice, security holes (row-level security, the anon role, who can call the edge function or the
database functions), Eastern→UTC conversion, call ID extraction, dedupe and versioning across
imports and the webhook, removal semantics, paging over 1,000 rows, and tests that don't test
what they claim. Skip style nits.

Two known points to judge, not just report: (1) Client views now name the company, not the
campaign, so a Client with two campaigns under one company name can't tell them apart; (2) an
imported call shows its raw tracking number as Source while a webhook call to the same number
shows its label.

For each finding: file and line, the concrete failure (input → wrong result), severity, and the
fix you'd make. Say what you checked and found fine.
