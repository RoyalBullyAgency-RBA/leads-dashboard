# 01: Can the app receive calls and texts from CallSling?

Type: research
Status: resolved
Blocked by: none
Map: [map.md](../map.md)

## Question

Calls and texts to a Facade number are Messages (Stefan, 2026-10-15). The Facade numbers are
CallSling tracking numbers. What can CallSling give the app, from primary sources (its API docs,
its webhooks, a test against our account where reads are allowed)?

- Per call: caller number, time, duration, tracking number (so the Client), recording, any
  transcript. Pushed (webhook) or polled?
- Texts: can a tracking number receive SMS at all, and is each text available to us?
- Why does our API key return 403 on every endpoint (reports.royalbully.com roadmap)? Plan,
  permission, wrong key or wrong base URL?
- Can a tracking number still forward to the Client's phone while we capture the call?

Prior art: reports.royalbully.com (Lovable `1bda8190`): `supabase/functions/fetch-calls`,
`auto-sync-calls`, `src/components/CallSlingTab.tsx`, `roadmap.md`.

## Answer

Researched twice, independently, on 2026-10-15: by a Claude subagent
([research/01-callsling-claude.md](../research/01-callsling-claude.md)) and by Sol
([research/01-callsling-sol.md](../research/01-callsling-sol.md)). Both partial: CallSling
publishes no API reference outside its signed-in portal. Claude checked the two key claims below
the same day.

- **The 403 is an IP allowlist, not the key.** Every `/api/all-calls`, `all-campaigns` and
  `tracking-numbers` request answers "Forbidden: Your server IP is not authorized to access
  this resource", with or without a key (Claude re-ran it). It worked in April 2026 (390 calls
  cached), and Supabase/Lovable functions have no fixed outgoing IP. Fix: CallSling support
  (allow our addresses, or ask how API access should work) or a fixed-IP relay.
- **CallSling can push.** Its official guide documents signed webhooks to our endpoint
  (HMAC-SHA256 in `X-Signature`, key from Account → API Integration), but not which events
  fire or what they carry (Claude read https://callsling.com/webhook-document).
- **Per call (field names from 1,214 stored rows):** call id, date, duration in seconds, status
  (completed, no-answer, busy), caller number (E.164), tracking number and its id, and a
  recording link (an HTML page around an audio file; old ones expire). **No transcript**: the
  reports app makes its own with Gemini. Caller city is always empty.
- **Texts:** CallSling numbers send and receive SMS, and `/api/all-texts` exists behind the same
  IP gate; fields unknown. Whether every Facade number has SMS on is unverified.
- **Forwarding while we capture:** yes, CallSling forwards and records the same call. We only
  learn of a call from CallSling afterwards (webhook or fetch); nothing can be stored before the
  Client's phone rings without a different phone layer. The forwarding target is set in the
  CallSling dashboard only.
- **Prior art gaps:** `fetch-calls` hid the real 403 message; `auto-sync-calls` uses a
  different auth header from `fetch-calls` and fetches only the first page of 30 days.
- **Next, needs someone signed in to CallSling or its support:** the API Integration page's
  docs, which events the webhook sends (calls? texts?), and the IP allowlist.
- **For Stefan (feeds 06 and "Calls and chats in detail"):** "stored first" for a call can only
  mean "stored when CallSling tells us", after the call has rung through.

## Comments

### 2026-10-15: follow-up for Stefan (he has the CallSling login)

Checklist, signed in at callsling.com:
1. Account → API Integration: is there API documentation (a link, a PDF, a page)? Note the base
   URL and the auth header it shows. Is there an IP allowlist setting, and what's in it?
2. Same page, webhooks: where is the webhook URL set, and which events can it send (call
   started, call completed, recording ready, text received)? Is there a sample payload?
3. One tracking number's settings: is SMS on? Where does it forward to?
4. Don't paste any key into a ticket or chat; say where it is.

Support email, drafted for Stefan to send to support@callsling.com:

> Subject: API access blocked by IP allowlist; webhook events
>
> Hi, we're Royal Bully Agency (account owner: Stefan). Our calls to the API
> (`https://callsling.com/api/all-calls`, `all-campaigns`, `tracking-numbers`) all return
> 403 "Your server IP is not authorized to access this resource." It worked in April 2026.
> Our integration runs on cloud functions without a fixed outgoing IP address.
>
> 1. How do we get API access from a host without a fixed IP: can the allowlist be turned off
>    for a key, or do you publish another auth method?
> 2. Which events can your webhook send (call completed, recording ready, text received), and
>    is there a payload example?
> 3. Can we read inbound texts on our tracking numbers through the API or webhook?
> 4. Is there API documentation we can be sent?
>
> Thanks, Stefan
