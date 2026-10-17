# Where things stand

_The one current-state record for the leads dashboard: agents start here, and Stefan's
status page is drawn from it. Update it at every checkpoint. Decisions and their history
live on the GitHub issues linked below; this file only points to them._

**As of:** 2026-10-17, session `656691f7` (checkpoint 1 done).
**Goal:** the first CallSling slice, spec #14, by Monday 2026-10-19 (Stefan, #12).
**Process:** the trial in `AGENTS.md`, "How work flows".

## Checkpoints for #14

States: not started, building, implemented (tests pass, reviewed), verified live.

| # | Checkpoint | State | Done when | Waits on |
|---|---|---|---|---|
| 1 | Real entry page and sign-in | implemented; sign-in checked against the live Cloud from a local run | Round 3 layout of A rebuilt on `main`; real account and session on Lovable Cloud; signed-out visits go to the entry page; empty dashboard says how data gets in | nothing |
| 2 | Past calls visible | not started | Call Reports CSV → stored Messages → clients and campaigns in the sidebar, table, details; re-import adds nothing | Stefan plugs in the CallSling data first (2026-10-17): a real Call Reports CSV; its exact columns are unconfirmed |
| 3 | Webhook capture | not started | Signed delivery stored as received; unsigned one refused | Stefan plugs it in (2026-10-17): signing key, URL in CallSling, test call and text |
| 4 | Live calls and texts visible | not started | Real test deliveries mapped into the view; same call from CSV and webhook shows once | checkpoint 3's real samples |

## Next action

**Stefan: open the app on Lovable** and try sign-up, sign-in and sign-out; react to anything
that looks or behaves wrong. Then plug in the CallSling data (below).

**Claude: checkpoint 2** once the CSV is in hand: read its real columns, then build the import
against them. The sidebar groups by client (CallSling company) with campaigns under each
(Stefan, 2026-10-17: "the view is like per client").

Checkpoint 1 record: screenshots and the walkthrough script in `checkpoint-1/`; Sol's review in
`briefs/checkpoint-1-review/` (two findings, both fixed). Inferred and shown in the app for
Stefan to react to: sign-out ends this browser's session only, not other devices'.

## Waiting on Stefan

- A real Call Reports CSV from CallSling (checkpoint 2). It holds callers' numbers, so it is
  never committed.
- For checkpoint 3: the CallSling webhook setup, which Stefan does.

## Pointers

- Spec: #14 (stories marked **inferred** are Claude's; show them in the app, don't ask in writing).
- Decisions and the wider map: #12. CallSling facts: #1. What a Message holds: #6.
- Accepted prototype: branch `prototype/first-pages`, `pnpm prototype`.
- Terms: `GLOSSARY.md`.
- Out of date: `pages/overview.html` (the Roadmap page). It is to be redrawn from this file.
