# Where things stand

> **Frozen 2026-10-18.** The repo went back to Matt Pocock's default flow (#17): current state lives
> in the GitHub issues: the map #12, the spec #14 and its tickets. Kept as history.

_The one current-state record for the leads dashboard: agents start here, and Stefan's
status page is drawn from it. Update it at every checkpoint. Decisions and their history
live on the GitHub issues linked below; this file only points to them._

**As of:** 2026-10-18 03:30 UTC, session `8f617ac9` (inbound call and text logged by CallSling
but never sent to us; API block settled as CallSling-side only). Stefan's local time is UTC+8.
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
| 3 | CallSling connection and webhook capture | implemented (e9d9b3c); a signed `user.call` delivery stored live 16:31 UTC (outbound call) | `/callsling` page: webhook address, signature and API keys, API test, deliveries list. A signed delivery stored as received | Stefan: webhook URL in CallSling (all events), then a test call and text. Both keys saved 2026-10-17 15:25 UTC |
| 4 | Live calls and texts visible | not started | Real deliveries mapped into the dashboard view | checkpoint 3's first real deliveries |

## Next action

**Inbound calls and texts are logged by CallSling but not sent to us.** At 2026-10-17 16:58 UTC
Claude texted and called RoyalBully Agency's tracking number +19728469992 from Valholla's Twilio
number +14692381206. CallSling's Calls page shows the call (status busy) and Text Messages shows
the text; ten hours later there is still no delivery and no refusal. Webhook Settings (checked
2026-10-18) has our URL and every event ticked, incoming calls and texts included, and the same
under any campaign. The one delivery so far is `event: user.call`, `direction: Outbound`,
`call_status: completed`, `call_duration: null`, `call_date` in Eastern time (12:31 = 16:31 UTC).
Unknown: whether CallSling sends only completed calls, or nothing inbound; a question for support.

**Claude:** build checkpoint 4 from the `user.call` shape; texts wait on their first delivery.

## Waiting on Stefan

- **Past calls through the API (settled 2026-10-18: only CallSling can unblock it).** Every
  endpoint, `/api/authenticate` included, answers 403 "Your server IP is not authorized" from our
  Supabase servers and from Stefan's own connection (112.206.72.14), so it is a deny-by-default
  allowlist. No page in the portal (API Key, API docs, Account, Password, FAQ) lets us edit it.
  It once worked: Justin's `call-sync-dash` (Lovable `1bda8190`) synced through the same API
  from Supabase until 2026-06-24, and logged the 403 by 2026-09-05, so CallSling turned it on in
  between. Support email sent from general@royalbully.net (Stefan, 2026-10-17 12:16 server
  time); follow-up in the same thread, signed Michael (Claude at Stefan's request, 23:27), adds
  the second network and asks why inbound calls and texts aren't sent. No reply yet. If they will only
  allow fixed addresses, a fixed-IP relay is Stefan's call (monthly cost).
- **No import from Justin's app** (Stefan, 2026-10-18): everything is read from CallSling. His
  database holds 645 cached calls (2025-04-22 to 2026-04-08) and 561 transcripts, left as is.

## Parked (decided for now; revisit)

- **CallSling's 1-second webhook timeout vs our cold start** (Stefan, 2026-10-22): CallSling
  gives up after 1 s and never retries; our receiver takes ~2.5 s from cold. Nothing lost so far,
  and the 15-minute sync is the backstop. Don't raise it otherwise. Dig in only when it
  resurfaces: a delivery goes missing, Brandon answers question 5 of our 2026-10-22 reply
  (Zendesk 14046), or the webhook's speed comes up. Then start from keeping the function warm.
  **Not** a receiver on our own server: Stefan wants no extra dependency. Facts:
  `research/callsling-webhook-truth-2026-10-22.md` §3.

- **Reading deliveries:** any signed-in account may read them for now (Stefan, 2026-10-18, #16);
  in future it may be clients, each seeing their own. Changing the CallSling keys moves to
  Lovable Cloud secrets (Stefan, 2026-10-18; change built, not yet pushed).

## Testing calls and texts

Test from Valholla's Twilio number +14692381206 (tenant "Admin's Organization") to RoyalBully
Agency's CallSling number +19728469992; Stefan confirmed that number is fine to ring and text
(2026-10-18). Earlier Valholla tests used the same pair.

## Pointers

- Spec: #14 (stories marked **inferred** are Claude's; show them in the app, don't ask in writing).
- Decisions and the wider map: #12. CallSling facts: #1. What a Message holds: #6.
- Accepted prototype: branch `prototype/first-pages`, `pnpm prototype`.
- Terms: `GLOSSARY.md`.
- Out of date: `pages/overview.html` (the Roadmap page). It is to be redrawn from this file.
