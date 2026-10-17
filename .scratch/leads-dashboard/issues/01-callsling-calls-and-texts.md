# 01: Can the app receive calls and texts from CallSling?
> **Moved to GitHub as [#1](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/1) on 2026-10-17.** This file is frozen; edit the issue.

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

### 2026-10-15: read in the CallSling portal (Claude in Chrome, Stefan signed in, read-only)

- **Official API spec found:** Swagger at https://callsling.com/api/documents, raw spec
  `https://callsling.com/api/api-doc.json` (saved as
  [research/01-callsling-api-doc.json](../research/01-callsling-api-doc.json)). Auth header:
  `AuthorizationToken: Token api_key=<key>` (what `fetch-calls` uses; `auto-sync-calls`' Bearer
  is wrong). All endpoints are POST.
  - `/api/all-calls` (filter by tracking number, status, dates; paged): call_id,
    caller_phone_number, call_duration, call_date, call_status, caller city/state/country,
    recording_url, tracking_phone_number, tracking_number_id.
  - `/api/all-text` (same filters): sender_phone_number, text_body, tracking_phone_number,
    tracking_number_id, campaign_id, company_id, sender city/state/country. **No date field in
    the schema**; to confirm against a real response.
  - `/api/send-sms` (tracking number, to, message, media): we could text a Client's phone
    from a Facade number (ticket 10). `/api/make-call` exists too.
  - `/api/tracking-numbers`, `/api/all-companies`, `/api/all-campaigns`, `/api/statistics`.
  - The spec says nothing about an IP allowlist; the live 403 says there is one.
- **Dashboard notices** advertise "Webhook Integration: send call/text data triggers to your
  CRM", "Developer API v2.0" and "Call Transcriptions: convert call recordings into searchable
  text automatically". So CallSling may transcribe for us; to confirm (cost, availability).
- **Settings pages are closed to Stefan's login (confirmed on a second visit, 2026-10-15):** a
  request for `/webhook-settings` or `/api-key` is redirected by the server to `/home`, while
  `/calls` and `/text-leads` load (checked with read-only requests from the signed-in page). The
  login sees every company, number, call and text, so it's an agency-level login without
  access to these two settings, whether by role, plan or a feature not switched on. The account
  owner (likely michael@royalbully.com, the RoyalBully Agency company's login) or support must
  open them. The API key page's content was never read.
- **Call transcription is CallSling's own feature,** switched on per tracking number ("Enable
  this feature within your Tracking Number Settings", dashboard notice); not checked whether
  it's on for any number.
- **Texts arrive:** the Text Messages inbox lists inbound texts per tracking number (date,
  sender, tracking number, message). The Facade number 972-865-8222 (RoyalBully Agency)
  receives texts; mostly vendor spam and verification codes.
- **Companies with tracking numbers** (count): Anderson Plumbing 3, Art Electric & HVAC 1 + Art
  HVAC 1, Drainiacz 1, Flying Cow Roofing (campaign "WB Roofing") 2, Johns Roofing 1, Mobile
  Monkeys Garage 0, North Dallas Roofing 2, Nu Sunn 1, RoyalBully Agency 2, SVI Insurance
  Group 0, Trake Construction 1. No Trinity, Home Base, Adventure Rhyme, The Wedge, Omerta.
- **Still to do, with the owner login or support:** webhook events and payload, the IP
  allowlist, Developer API v2.0 and its auth, whether built-in transcription is on our plan.
  The support email above still applies, minus question 4.

### 2026-10-16: sending the support email (Stefan's decisions)

- Send the drafted support email above **from general@royalbully.net** through its webmail in
  Chrome (Stefan signs in; not Resend). Ask support to copy michael@royalbully.com, the
  RoyalBully Agency company's CallSling login and likely owner, in case access changes need
  the owner's approval. Add: "Stefan's login can't open Webhook Settings or API Settings; please
  give it access, or tell us which events the webhook sends." Drop question 4 (the API spec is
  public at https://callsling.com/api/documents).
- Not sent yet as of this note.

### 2026-10-16: new order before support (Stefan)

Support is now the last resort. Order:
1. Stefan tries the CallSling iOS app (App Store id 1567538164, built for iPad) with his own
   login: does it show webhook or API settings? Low odds: the web server redirects those pages
   for his login, so it looks like a permission rather than a device limit.
2. If not, Stefan asks Michael: preferably to give Stefan's login access to Webhook Settings and
   API Settings, otherwise to sign in himself or share his login with Stefan. No 2FA on
   callsling.com/login (checked 2026-10-16). Stefan types any password; none goes in a ticket or chat.
3. Claude checks, read-only, in Chrome: the webhook events and payload, the API key page, any IP
   allowlist setting, then re-runs an API call to see whether the 403 is gone. It changes no settings
   without Stefan's yes.
4. Only if that is still blocked, send the support email (2026-10-16 note above).
- Step 1 done, 2026-10-16: Stefan found no webhook or API settings on his phone. Next: Michael.

### 2026-10-17: read-only check with the access Stefan now has (Claude in Chrome)

Stefan signed in; Claude only read pages and ran read-only API calls (no clicks, saves or key
generation). The key never left the page.
- **Webhook Settings opens.** One Webhook URL field, empty, so nothing is sent today. Event
  boxes are all ticked: calls (incoming, outbound), texts (incoming, outbound), email (incoming,
  outgoing). The page sits under a company selector (WB Roofing shown); whether the URL is per
  company or account-wide is unverified. The payload is still undocumented: the Webhook
  Documentation page is the same public signature guide (HMAC-SHA256 in `X-Signature`).
- **API Key page opens.** A key exists (21 characters); buttons Show, Copy, Generate New Key. **No
  IP allowlist setting** on it or the webhook page. Its user guide says `Authorization: <key>`
  and `/api/authenticate`; the Swagger spec says `AuthorizationToken: Token api_key=<key>`.
- **The API is still blocked.** `/api/all-calls`, `all-text`, `tracking-numbers` and
  `all-companies` all answer 403 "Forbidden: Your server IP is not authorized to access this
  resource", with either header, with or without the signed-in session, and with no key at all.
  So the gate is before the key is checked, and nothing in the portal changes it: only support can.
- **Generate Signature Key** page not opened (the link may create a key).
- **Per tracking number (13 numbers on the Numbers page):** recording on for all 13; texts on for
  10; call transcription (`is_transcribe_enabled`) off for all 13. One number has a separate
  `transcribe` box on (20165055), probably voicemail transcription; unverified.
- **What this means for the design:** the webhook needs no allowlist, so calls and texts can
  arrive by webhook once the app has an endpoint and Stefan agrees to set the URL. The API
  (backfill, file-free import of old calls) waits on support; per the 2026-10-16 order that's
  step 4, the support email, minus the question about settings access.

### 2026-10-17: audit of "do we 100% need CallSling support?" (Sol + Claude subagent, two rounds)

Brief and replies: [briefs/callsling-api-route/](../briefs/callsling-api-route/). Both auditors
answered blind, then read each other's reply; they converged. **Support is not 100% needed.**
This corrects the note above, which put the API behind support as the only way to backfill.
- **New calls and texts:** the webhook (no allowlist; payload unproven until one test call and
  one test text reach an endpoint). Zapier is a fallback: a private "Callsling (1.0.0)" app,
  trigger "Company Activity" with All Calls, Email Leads and Text Leads; it signs in with the
  CallSling email and password.
- **Historical calls:** Call Reports (`/call-reports`) shows 910 calls, All Campaigns, Apr 1 to
  Oct 16, with CSV and PDF export (columns Company, Source, Date & Time, Caller, Tracking Number,
  Location, Status, Duration, Tag, Recording, Notes; Recording shows URLs on screen, CSV not
  downloaded). Plus the reports app's stored calls (calls only; many recording links expired).
- **Historical texts:** `/text-leads` shows date, sender, tracking number and message; no export
  found. Copying from the portal is the no-support fallback; a bulk export may need support.
- **The API:** still an IP gate in front of the key. Not proven support-only: Michael's (owner)
  view of `/api-key` is unchecked, and the hidden `authorize_setting` field is unexplained.
- `/api/calls` and `/api/sms` (not in the spec) answer keyless requests with
  `{"error":"HTTP Token: Access denied"}`, not the IP message; undocumented, not a route.
- If support is contacted, ask: where IP authorization is managed and what works with rotating
  cloud egress (and what `authorize_setting` is); webhook fields, company scope, timing, IDs,
  retries; a historical text export with timestamps and IDs; recording retention and which
  setting turns on call transcription, and its price.
