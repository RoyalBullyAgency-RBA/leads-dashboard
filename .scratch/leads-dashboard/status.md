# Where things stand

_The one current-state record for the leads dashboard: agents start here, and Stefan's
status page is drawn from it. Update it at every checkpoint. Decisions and their history
live on the GitHub issues linked below; this file only points to them._

**As of:** 2026-10-17, end of session `c319c458`.
**Goal:** the first CallSling slice, spec #14, by Monday 2026-10-19 (Stefan, #12).
**Process:** the trial in `AGENTS.md`, "How work flows".

## Checkpoints for #14

States: not started, building, implemented (tests pass, reviewed), verified live.

| # | Checkpoint | State | Done when | Waits on |
|---|---|---|---|---|
| 1 | Real entry page and sign-in | not started | Round 3 layout of A rebuilt on `main`; real account and session on Lovable Cloud; signed-out visits go to the entry page; empty dashboard says how data gets in | nothing |
| 2 | Past calls visible | not started | Call Reports CSV → stored Messages → clients and campaigns in the sidebar, table, details; re-import adds nothing | checkpoint 1; Stefan downloads a real CSV (its exact columns are unconfirmed) |
| 3 | Webhook capture | not started | Signed delivery stored as received; unsigned one refused | checkpoint 1; going live needs Stefan's yes to each: signing key, URL in CallSling, test call and text |
| 4 | Live calls and texts visible | not started | Real test deliveries mapped into the view; same call from CSV and webhook shows once | checkpoint 3's real samples |

## Next action

**Claude: start checkpoint 1.** Build from `prototype/first-pages` at `3058578` (layout,
colours, type; not its code). Lovable Cloud is enabled (2026-10-17). The sidebar groups by
client (CallSling company) with campaigns under each (Stefan, 2026-10-17: "the view is like
per client").

## Waiting on Stefan

Nothing right now.

## Pointers

- Spec: #14 (stories marked **inferred** are Claude's; show them in the app, don't ask in writing).
- Decisions and the wider map: #12. CallSling facts: #1. What a Message holds: #6.
- Accepted prototype: branch `prototype/first-pages`, `pnpm prototype`.
- Terms: `GLOSSARY.md`.
- Out of date: `pages/overview.html` (the Roadmap page). It is to be redrawn from this file.
