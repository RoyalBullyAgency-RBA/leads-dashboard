# Round 2: respond to the other auditor

A second auditor (a Claude subagent) answered the same brief independently. Its reply is below.
Talk to it through me:
1. Where you disagree, say which reading is right and why, with evidence (re-check within the
   brief's limits where you can; same read-only rules).
2. What it found that you missed: verify it if you can, or mark it unverified.
3. Your revised verdict on "do we 100% need CallSling support?" and the exact support questions,
   if any. Under 400 words.

--- Claude subagent's reply ---
# Reply (Claude subagent): CallSling route and whether support is needed

## Status

**Answered.** No, Stefan does not 100% need CallSling support. New calls and texts can arrive by webhook, and historical calls by CSV export, without support. Support is needed for one thing: the pull API (`/api/all-*`), which stays behind an IP gate that only CallSling controls. Bulk historical **texts** probably need it too.

## 1. Cause of the 403

**Observed**
- Keyless POSTs on 2026-10-16 22:20 GMT returned the same 403 IP message from `/api/all-calls`, `/api/all-text`, `/api/statistics` and `/api/blocked-numbers`. The same 403 came back on `www.callsling.com` and `api.callsling.com` (server: LiteSpeed). `/api/v1/…`, `/api/v2/…` and `/v2/api/…` return the HTML 404, so there is no alternative versioned path.
- `http://callsling.com/api/all-calls` redirects with a 302 to `https://callsling.com/api/api.php`, so one PHP router handles every documented endpoint.
- The spec has a single `ApiKeyAuth` scheme (`AuthorizationToken`, sources/01-callsling-api-doc.json:17-23). It documents only 400 and 401 ("HTTP Token: Access denied") responses, with no 403 and no IP rule (lines 331-351, 852-872).
- `/api/calls` is still not IP-gated and answers `200 {"error":"HTTP Token: Access denied"}`. That is the same message the spec documents for 401.
- Brief lines 39-44: the 403 is identical with no key, with the real key in either header, and with the session cookie.

**Inferred**
- The gate runs before the server knows which account is calling, because a request with no key gets the same answer. So it is a server-level allowlist, or one that is not tied to the key, and no account setting we could see controls it. The `/api-key` page has no IP field. The meaning of its empty hidden `authorize_setting` input is unknown.
- **Certainty: high** that this is an IP gate controlled by CallSling. **Medium** that no owner-only setting exists. Michael's view of `/api-key` would settle that.
- No documented auth method, endpoint or version gets past it. A fixed-IP proxy helps only after CallSling allowlists that IP.
- I deliberately did not try header spoofing such as `X-Forwarded-For`. That would be circumventing an access control.

## 2. Routes

| Route | Support? | Fixed IP? | Delivers | Unknown |
|---|---|---|---|---|
| **Webhook** (`/webhook-settings`, brief l.23-26) | No. Stefan can save the URL; saving is a settings change, so it needs Stefan's yes. | No. It is inbound to our edge function. | Live incoming and outgoing calls and texts (and email), scoped to one company or "All Campaigns". Signed with HMAC (`/webhook-document`). | Payload fields (recording, duration, status?), whether it fires at call start or end, retries. **No history.** Generating the signature key is also a change. |
| **Pull API** `/api/all-calls`, `/api/all-text` | **Yes** | **Yes**: a static-egress proxy in front of Supabase | Calls with full fields and history (`date_range: all_time`, `start_date`; spec l.~700-745). Texts: sender, body, tracking number. | Whether CallSling will allowlist an IP; whether the key is valid; texts have **no date field** in the spec. |
| **Zapier**: private app "Callsling (1.0.0)", invite on `/zaiper-integration`; tutorial Google Doc `1e_MwZY4…` | No | No | Trigger "Company Activity" with calls (campaign, caller, tracking number, status, recording URL, duration, date, source) and texts (tracking number, from, message, date). Can forward to our endpoint. | Whether it still works (it may call the same gated API); poll interval; Zapier plan cost; Stefan would type the CallSling password into Zapier. No history. |
| **Call Reports CSV** (`/call-reports`, link `modern-report.php?…&export=csv`; FAQ "Can I export reports to excel?") | No | No | Historical calls over a custom date range. Columns: Company, Source, Date & Time, Caller, Tracking Number, Location, Status, Duration, Tag, Recording, Notes. This fits "file import". | Whether the Recording column holds a URL; row limits. The export was not clicked. |
| **Texts history** (`/text-leads`) | Likely | No | Portal table: Date, Text From, Tracking Number, Message. **No export link found.** | Any bulk export. Scraping the portal is possible but fragile. |
| **Per-call email alert** (FAQ: "Email Alert for every call", set per number) | No | No | An email for each call, which could be parsed. | Content; texts not covered. Fallback only. |
| **Token API** `/api/calls`, `/api/sms`… | Unclear | No | Probably what the mobile app uses. | Auth is undocumented. It would mean reverse-engineering a private API. **Not recommended.** |
| **Transcript** | No | No | CallSling's per-number transcription, on for 1 of 13 numbers (brief l.46-47), or our own from `recording_url`. | Cost, and whether the webhook carries the transcript. |

## 3. Verdict

- **Support is not needed** for live calls and texts (webhook, with Zapier as a fallback) or for historical calls back to April (CSV import). **Confidence: medium-high.** The webhook payload is still untested: point it at a capture endpoint and make one test call and one test text.
- **Support is strictly needed** for:
  - any API polling, whether for backfill, reconciliation, or catching up after a missed webhook;
  - bulk historical texts, unless Michael's login shows an export.
  **Confidence: high.**
- **What to ask support:**
  1. Is `/api/*` restricted by a server IP allowlist? Is it global or per account? Can you allowlist our fixed IP `<x>`, or lift the restriction for our key? What is the API key page's `authorize_setting`?
  2. What is the webhook payload for each event? Does it include `recording_url`, duration and status? Does it fire after the call ends? Are failed deliveries retried?
  3. Can you export all inbound texts since April 2026?
  4. What does transcription cost?
- **Before emailing:** have Michael open `/api-key` and `/webhook-settings`, to rule out an owner-only IP setting.

## Checks not done

- Opening `/webhook-signature-key`, `/report-setting`, `/lead-settings` or `/sub-users`.
- Clicking the CSV export, Save, Generate or the Zapier invite, and calling `/api/authenticate`.
- Any test with a real key, and any probe from a static-IP or Supabase host.
- Reading the Automation Rules page beyond its header ("apply tags/scores, and route"). It looks unrelated to export.
- I could not find a public Zapier listing (web search returned nothing for CallSling). The Chrome tab was opened and then closed.
