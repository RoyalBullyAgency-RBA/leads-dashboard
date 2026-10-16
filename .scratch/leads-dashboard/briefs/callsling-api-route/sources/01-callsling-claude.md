# CallSling as a lead source: what we can get, and why the key gets 403

Ticket 01 research, 2026-10-15. Read-only. Claude's independent answer, written before seeing Sol's.

## Status

**Partial.** CallSling has **no public API documentation, help centre or developer pages**. The
docs are presumably inside the logged-in portal, which this run did not sign in to. So the answers
below rest on four kinds of evidence:

- live probes of `callsling.com` with no key or a dummy key, which change nothing;
- the existing reports app's code (Lovable project `1bda8190-…`);
- that app's database, read as aggregates and field names only (no lead values);
- ClickUp history.

The 403 question has a strong, evidence-backed answer. Webhooks, SMS fields and transcripts
remain unproven.

## Answers

### 1. Per call: what we get, and is it pushed or polled?

**Fact: these fields come back from `POST https://callsling.com/api/all-calls`.** This is the key
set of all 1,214 stored API rows in `oakpoint_calls.call_data` (aggregate `jsonb_object_keys`
query, 2026-10-15):

| Field | Type | Shape / note |
|---|---|---|
| `call_id` | number | |
| `call_date` | string | `YYYY-MM-DD HH:MM:SS`; timezone not stated |
| `call_duration` | number | seconds (0–1526 seen) |
| `call_status` | string | `completed`, `no-answer`, `recording`, `busy` |
| `caller_phone_number` | string | E.164, `+1…` |
| `caller_city`, `caller_state`, `caller_country` | null | null in every stored row |
| `tracking_number_id` | number | CallSling's id for the number; maps a call to a client |
| `tracking_phone_number` | string | E.164 |
| `recording_url` | string | `https://callsling.com/recording-<id>`; null on no-answer and busy |

- **Request shape.** `sync-oakpoint-calls` sends `page`, `per_page`, `tracking_number_id`,
  `date_range` (`today`, `custom`, `last_30_days`), `start_date` and `end_date`. The response
  is `data.calls[]` plus `data.total_records`.
  - The code comments say the real page size is 100 and that the API "returns duplicates across
    pages", so it de-duplicates by `call_id`
    (`supabase/functions/sync-oakpoint-calls/index.ts`, the pagination loop and the
    "Deduplicate by call_id" block).
  - One request covers one `tracking_number_id`. No code calls it without one.
- **Recording.** `recording_url` is an HTML page wrapping an `<audio><source>` that points at an
  S3 file, not the audio itself. `transcribe-audio/index.ts` (`resolveAudioUrl`) scrapes the
  `<source src>` before downloading.
  - The URL fetches without CallSling auth: the function sends no auth header.
  - 219 of 561 transcription attempts failed with "Recording expired or no longer available"
    (`call_transcriptions` aggregate). Recordings 0–100 days old did transcribe.
  - Retention is therefore unknown (see Remaining uncertainty).
- **Transcript.** No transcript field appears in any API row. The reports app makes its own,
  with Gemini 2.5 Flash through the Lovable AI gateway (`transcribe-audio/index.ts`), and caches
  them in `call_transcriptions`.
  - Hypothesis: CallSling's API offers no transcript at all. Unverified, because there are no
    docs.
- **Pushed or polled.** Every existing integration **polls**:
  - `fetch-calls`, `sync-oakpoint-calls` and `auto-sync-calls`;
  - the only public third-party code found, `justinbalaguer/dashboard`
    `src/app/api/reports/callsling/route.ts` (commit `b54836f`, 2025-05-28).

  **No webhook or push feature was found.** `/api/webhook` and `/api/webhooks` return 404, and
  no CallSling page or listing mentions webhooks. Absence of evidence, not proof: the portal
  might have per-number "notify URL" settings that this run could not see.

### 2. Texts: can a tracking number receive SMS, and can we get each one?

- **Fact: CallSling numbers do SMS in some form.**
  - The iOS app listing says "Send and Receive Calls & SMS via WiFi" and has release notes about
    messaging (https://apps.apple.com/us/app/callsling/id1567538164).
  - The portal has had a `/text-leads` page since at least 2016 (Wayback CDX:
    `http://www.callsling.com:80/text-leads 20160818181239`). It redirects to login today.
- **Fact: the API has text endpoints.**
  - `/api/all-texts` and `/api/all-text-leads` return the same IP-gate 403 JSON as `/api/all-calls`.
  - Made-up neighbours such as `/api/texts`, `/api/messages`, `/api/text-leads` and
    `/api/all-sms` return the HTML 404.
  - Separately, `/api/sms` belongs to a second, token-gated API family (see question 3).
  - So text records very likely exist per number and are listable by API. **Their fields and
    parameters are unknown**, and no existing Royal Bully code calls them.
- **Fact: at least one number failed to receive a verification text.** ClickUp general chat,
  2026-09-24: Homebase Roofing's "callsling number cant receive the code for registering"
  TikTok.
  - Hypothesis: short-code or A2P verification texts don't reach these VoIP numbers, while
    ordinary person-to-person texts may still arrive. Unverified.
- **Not established:** whether SMS is turned on for every tracking number, or must be enabled
  or paid for per number. Also whether inbound texts are forwarded to the client's phone or
  only kept in the portal and app.

### 3. Why does our key get 403 on every endpoint?

- **Fact: the `all-*` endpoints are IP-allowlisted, and the IP check runs before the key check.**
  - From this machine, `GET` or `POST /api/all-calls`, `/api/all-campaigns`,
    `/api/tracking-numbers`, `/api/all-texts` and `/api/all-text-leads` all return:
    - `403 {"status":false,"message":"Forbidden: Your server IP is not authorized to access this resource."}`
  - The response is the same with no key, with a dummy key
    (`AuthorizationToken: Token api_key=invalid-test`), and for every endpoint.
  - An unknown path returns an HTML 404 instead. So the endpoints exist, and the gate is on the
    source IP.
- **Fact: the reports app hid that message.**
  - On a non-OK response, `fetch-calls` returns only `{"error":"API request failed: 403"}` to
    the caller and logs CallSling's body only with `console.error`
    (`supabase/functions/fetch-calls/index.ts`, each `if (!response.ok)` block).
  - On 2026-09-05 the Lovable agent saw only "403" and concluded "the CallSling API key is
    being rejected". That message is in the project's chat history, and it is where the
    roadmap line came from.
  - The real reason would be in that edge function's logs, which were not checked.
- **Fact: the same setup worked before.**
  - `cached_callsling_calls` holds 390 calls for tracking number `20170525`, synced in 2026-04
    through the same edge function.
  - `oakpoint_calls` was last synced 2025-12-02.
  - So Supabase egress IPs got through then, and are blocked by September 2026.
- **Fact: Supabase Edge Functions have no static egress IP**, so an IP allowlist can't be
  satisfied from them directly. Supabase recommends an outbound proxy with a static IP
  (https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0).
- **Base URL and header look right.**
  - `fetch-calls` and `sync-oakpoint-calls` use `https://callsling.com/api/<endpoint>` with
    `AuthorizationToken: Token api_key=<key>`.
  - An independent developer's code uses exactly the same URL and header (`justinbalaguer/dashboard`,
    above), and those requests used to work.
  - **Exception:** `auto-sync-calls/index.ts` sends `Authorization: Bearer <key>`, which no other
    caller uses. That function is likely broken on its own account, whatever the IP gate does.
- **Second API family (fact, purpose unknown).** `/api/calls`, `/api/campaigns`, `/api/sms`,
  `/api/users` and `/api/numbers` are **not** IP-gated.
  - They answer `200 {"error":"HTTP Token: Access denied"}` to every dummy header format
    tried: `Authorization: Token token=`, `Authorization: Token api_key=`,
    `AuthorizationToken: Token api_key=`, `Bearer`, and `?api_key=`.
  - Its real auth format is undocumented.

**Hypotheses, ranked:**

1. **Most likely: an IP allowlist added to CallSling's `all-*` API between April and September
   2026**, or a per-account allowlist on Royal Bully's account. Supabase's rotating egress IPs
   now fail it. This fits every observation: all endpoints fail together, with any key or none,
   and the endpoints worked before.
2. **Possible on top of that: the key itself is also revoked or wrong.** It can't be tested while
   the IP gate answers first.
3. **Unlikely: plan or permission.** A permission problem would differ per endpoint or show an
   auth error, not an IP message for every caller.
4. **Ruled out: a wrong base URL.** Unknown paths give 404, and these give the gate's 403.

**What would settle it** (each needs Stefan or CallSling):

- Ask CallSling support (support@callsling.com) whether the API needs IP allowlisting, how to
  add an IP, and what the `/api/calls` token API is.
- Read `fetch-calls`' edge function logs for the 2026-09-05 calls (Lovable Cloud → Logs).
- Then test from a static-IP host with the real key.

### 4. Can a tracking number keep forwarding to the client while we capture the call?

- **Fact: forwarding and capture already coexist.** The stored API rows are calls to tracking
  numbers that CallSling recorded (`recording_url`) with dial outcomes `completed`, `no-answer`
  and `busy`. CallSling bridges the caller to a destination and logs and records the call. The
  2026-10-13 SyncUp notes confirm the facade-number model: CallSling numbers that Royal Bully
  owns, used for John's Roofing and Flying Cow.
  - Inference: `no-answer` and `busy` are the forwarded leg's outcome at the client's phone.
- **Fact: the forwarding target is set in the CallSling dashboard, not the API.** ClickUp
  general chat, 2025-11-06 (Justin): "I haven't found any indication of Callsling supporting
  changing forwarding number via API."
- **What "store first, then forward" can mean with CallSling:**
  - The call itself is always routed by CallSling. Our app never touches it live.
  - We learn about it after the fact by polling, minutes to hours later depending on the
    schedule.
  - Hypothesis: real-time capture before forwarding would need a different carrier layer, for
    example porting the number to Twilio, then Twilio → our webhook → forward. ClickUp,
    2025-12-03, sketches "Twilio → CallSling (If Miss Call) → Twilio (VAPI)", showing the team
    has considered chaining before. That is a scope decision for the user, not research.

## Facts vs hypotheses

| Claim | Kind | Evidence |
|---|---|---|
| `all-*` API rejects this machine's IP before checking the key | Fact | curl probes, 2026-10-14 16:40 UTC (server `date` header) |
| Same endpoints worked from Supabase edge functions in 2026-04 | Fact | `cached_callsling_calls` aggregate |
| Reports app hid the 403 body, so "key rejected" was a guess | Fact | `fetch-calls/index.ts`; Lovable chat 2026-09-05 |
| `auto-sync-calls` uses a different (Bearer) header | Fact | `auto-sync-calls/index.ts`, the `fetch('https://callsling.com/api/all-calls'` call |
| Call fields as listed; no transcript field | Fact | `oakpoint_calls` key aggregate |
| `all-texts` / `all-text-leads` endpoints exist | Fact | 403 vs 404 probes |
| CallSling added IP allowlisting in 2026 | Hypothesis | timing only |
| No webhooks | Hypothesis (absence) | 404 probes, no mention anywhere |
| Short-code SMS not delivered to these numbers | Hypothesis | one ClickUp report |
| `no-answer` / `busy` are the forwarded leg's outcome | Inference | call statuses |

## Checks done

- Read `fetch-calls`, `auto-sync-calls`, `sync-oakpoint-calls`, `transcribe-audio`,
  `CallSlingTab.tsx` and `roadmap.md` in Lovable project `1bda8190-…`.
- Ran aggregate-only SQL on that project's DB: row counts, date ranges, JSON key names, status
  values, the recording-URL host and shape, and transcription outcomes. No caller numbers or
  other lead values were read.
- Scanned the project's newest 100 Lovable messages (2026-04-03 to 2026-09-05) for the 403
  story.
- Made unauthenticated or dummy-key GET/POST probes to `callsling.com/api/*` read endpoints.
  - No `POST` went to `/api/sms` or to anything that could send or change data.
  - All of them were refused before doing anything.
- Looked for docs:
  - the Wayback CDX index of `callsling.com`;
  - subdomain DNS (a wildcard, all pointing to `35.174.50.110`), plus `robots.txt` and the
    sitemap;
  - web search, the App Store listing, GitHub code search, and the 2020 investnfreedom review
    ($15 per number per month then).
- Searched ClickUp for "callsling": the tasks, the 10/13 SyncUp, and general chat.
- Checked Supabase's docs on static egress IPs.

## Checks not done

- Signing in to the CallSling portal, where any API docs, SMS settings, webhook or "notify URL"
  options, IP allowlist settings and forwarding settings would be. This is Stefan's sign-in.
- Calling the API with the real key: the key is the `CALLSLING_API_KEY` edge-function secret in
  Lovable project `1bda8190-…`, value not read. It is pointless anyway until the IP gate is
  resolved.
- Reading `fetch-calls` edge function logs, which would hold the 2026-09-05 403 body.
- Asking CallSling support.
- Reading the project's older Lovable messages (before 2026-04-03), where the original API
  setup may be described.

## Coverage

- **Call fields:** high (real data).
- **Push vs poll:** medium. Polling is certain; the absence of webhooks is unproven.
- **SMS:** low to medium. The endpoints exist, but nothing is known about their fields.
- **403 cause:** high for "IP gate", low for whether the key is also bad.
- **Forwarding:** medium.

## Remaining uncertainty

- Whether CallSling offers webhooks or email-to-URL notifications per number.
- The parameters and fields of `all-texts` and `all-text-leads`, whether texts forward to the
  client, and whether SMS needs enabling per number.
- How long recordings are kept: 219 "expired" failures were seen, but they don't correlate
  cleanly with age.
- Whether CallSling will allowlist an IP, which forces a static-IP proxy in front of Lovable
  Cloud, and what the token-gated `/api/calls` family is. It might be an alternative without
  the IP gate.
- The timezone of `call_date`.
