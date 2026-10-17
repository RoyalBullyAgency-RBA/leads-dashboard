# Where things stand

_The one current-state record for the leads dashboard: agents start here, and Stefan's
status page is drawn from it. Update it at every checkpoint. Decisions and their history
live on the GitHub issues linked below; this file only points to them._

**As of:** 2026-10-18, session `8f617ac9` (CallSling support email sent; no deliveries yet).
**Goal:** the first CallSling slice, spec #14, by Monday 2026-10-19 (Stefan, #12).
**Process:** the trial in `AGENTS.md`, "How work flows".

**Order changed (Stefan, 2026-10-17, #14):** CallSling's webhook and API key first, no CSV.
Checkpoint 2 (CSV import) is dropped from this slice.

## Checkpoints for #14

States: not started, building, implemented (tests pass, reviewed), verified live.

| # | Checkpoint | State | Done when | Waits on |
|---|---|---|---|---|
| 1 | Real entry page and sign-in | implemented; checked against the live Cloud from a local run | Entry page, real accounts, signed-out visits go to the entry page | Stefan trying it on Lovable |
| 2 | ~~Past calls from CSV~~ | dropped (Stefan, 2026-10-17) | | |
| 3 | CallSling connection and webhook capture | implemented (e9d9b3c); functions live; unsigned delivery refused live | `/callsling` page: webhook address, signature and API keys, API test, deliveries list. A signed delivery stored as received | Stefan: webhook URL in CallSling (all events), then a test call and text. Both keys saved 2026-10-17 15:25 UTC |
| 4 | Live calls and texts visible | not started | Real deliveries mapped into the dashboard view | checkpoint 3's first real deliveries |

## Next action

**Stefan:** in CallSling's webhook settings, paste the address from `/callsling`, select all
events and save; then make a test call and send a test text to a CallSling number. Each should
appear under Deliveries within 10 seconds.

**Claude:** once deliveries arrive, read their real shape and build checkpoint 4 (Messages in
the view, grouped by client and campaign).

## Waiting on Stefan

- **Who may change the CallSling keys and read deliveries.** Under open sign-up, any new account
  can replace the signature key (stopping real deliveries or letting forged ones in) and read
  callers' details (Sol's review, P1 findings 1 and 2).
- **Past calls through the API:** CallSling's IP allowlist still refuses our servers (403,
  re-checked 2026-10-17). Support email sent from general@royalbully.net to
  support@callsling.com (Stefan, 2026-10-18); waiting on their reply. If they will only allow
  fixed addresses, a fixed-IP relay is Stefan's call (monthly cost).

## Pointers

- Spec: #14 (stories marked **inferred** are Claude's; show them in the app, don't ask in writing).
- Decisions and the wider map: #12. CallSling facts: #1. What a Message holds: #6.
- Accepted prototype: branch `prototype/first-pages`, `pnpm prototype`.
- Terms: `GLOSSARY.md`.
- Out of date: `pages/overview.html` (the Roadmap page). It is to be redrawn from this file.
