# CallSling webhook: what we know, 2026-10-22

One checked record of what CallSling's webhook sends us, built before replying to Brandon on
Zendesk 14046 (his reply of 2026-10-22 11:32 UTC: `callsling-support-2026-10-22.md`). Each fact
names its source. Times are UTC unless marked.

Sources:
- **DB**: Lovable `query_database` on `callsling_deliveries` (every signed delivery, as received),
  `callsling_api_rows` (CallSling's API, read by the history load and the 15-minute sync) and
  `callsling_connection`, read 2026-10-22 11:45–11:56.
- **Docs**: CallSling's payload documentation, reviewed by them 2026-10-22:
  `callsling-webhook-docs-2026-10-22.md`.
- **Portal**: Sol's read of the CallSling portal, 2026-10-22:
  `../briefs/callsling-portal-2026-10-22/reply.md`.
- **Twilio**: message `SMffea7bb89589c50faaf3d78d9f970d78`, Valholla's account.

## 1. Incoming texts now arrive (fixed)

- Test text from Valholla's Twilio +14692381206 to RoyalBully Agency's +19728469992 (the test
  pair Stefan cleared 2026-10-18), sent 11:54:17, Twilio `delivered` 11:54:25 (Twilio).
- Stored as delivery `7bf46da7-078e-47d3-a149-c920e4c37cb4` at **11:54:20**: `event: user.text`,
  `sms_id 4732298`, `text_date "2026-10-22 07:54:19"` (Eastern), `direction "Incoming"`,
  `tracking_number_id` as a string `"20165050"`, no `text_id`; from 54.87.92.140, no User-Agent
  (call deliveries say `GuzzleHttp/7`) (DB).
- Before the fix, none of the four texts of 17–18 Oct (4727485, 4727505, 4727684, 4727866)
  arrived, and no refusal was recorded after 18 Oct 09:49 (DB).

## 2. Inbound calls: only answered or "Missed" calls arrive, never busy or no-answer

Every call in CallSling's API since the webhook went live (first delivery 2026-10-17 16:31:19),
against our deliveries (DB):

| Call | When (CallSling time) | API status, duration | Webhook |
|---|---|---|---|
| 43335931 | 17 Oct 12:31 (ET) | completed, 3 s | yes: Outbound, completed, no duration |
| 43335944 | 17 Oct 12:40 (ET) | **busy**, 0 | **none** (our test) |
| 43335963 | 17 Oct 12:58 (ET) | **busy**, 0 | **none** (our test) |
| 43336926 | 18 Oct 11:37 (CT) | completed, 16 s | yes: completed, 44 s |
| 43338422 | 19 Oct 09:08 (CT) | **Missed, 0** | yes: **completed, 25 s** |
| 43339138 | 19 Oct 10:57 | completed, 43 s | yes: completed, 45 s |
| 43339250 | 19 Oct 11:16 | completed, 525 s | yes: completed, 535 s |
| 43340541 | 19 Oct 15:08 | completed, 64 s | yes: completed, 73 s |
| 43340954 | 19 Oct 16:46 | completed, 60 s | yes: completed, 64 s |
| 43342953 | 20 Oct 11:14 | completed, 14 s | yes: completed, 23 s |
| 43346176 | 21 Oct 09:57 (CT) | **Missed, 0** | yes: **completed, 16 s** |
| 43349111 | 22 Oct 07:32 (ET) | **no-answer, 0** | **none** (our test, placed 11:32 UTC by Claude session 133f029c) |

- **Busy and no-answer: never sent** (3 of 3), including 43349111 after today's text fix.
  Brandon says busy calls are sent; our record says not.
- **"Missed" calls are sent, but as `completed` with a duration** (2 of 2): the mismatch Brandon
  is fixing "by the end of next week".
- **Webhook durations run longer than the API's** on every completed call: +2 to +28 s (most
  likely ring time included; inference).
- Every call delivery is `event: user.call` with a `call` object, matching the docs. Brandon's
  `user.calls` / `calls.call_status` doesn't appear in the docs or in any delivery; most likely
  a typo (inference).
- One delivery per call; the docs say a call "can produce multiple status updates". We have never
  had a second one.

## 3. CallSling's 1-second timeout is shorter than our cold start

**Corrected 2026-10-23:** Brandon says the docs are wrong; the timeout is **10 s**, no retries, and a
timeout does not block later deliveries (`callsling-support-2026-10-23.md`).

- Docs: "Live Callsling webhook delivery has a 1-second overall timeout" and "There is no retry
  loop in this service."
- Our receiver, GET (stores nothing), 2026-10-22 ~11:50: first request **2.51 s** (cold), then
  0.16–0.37 s (curl from Stefan's PC).
- Every stored delivery landed 0.95–2.29 s after the payload's `timestamp` (second resolution),
  so several finished after CallSling's 1 s, and were stored anyway (DB). So far a timeout hasn't
  lost a delivery we know of, but CallSling's own log will record those as failures, and with no
  retry a request that never reaches us is lost.
- **Parked** (Stefan, 2026-10-22), then settled by the 10 s correction above. Revisit only if a
  delivery goes missing; first option is keeping the function warm; no receiver on our own server
  (no extra dependency).

## 4. API access: working through our relay

- Approved for our server's outgoing address (173.214.169.34) on 2026-10-20; Lovable Cloud's
  addresses are not allowlisted, so calls go through the relay (ADR 0001).
- `callsling_connection`: API check 200 at 2026-10-21 17:10:07 ("Calls fetched successfully");
  the 15-minute sync's last run ended 2026-10-22 11:45:33, done (DB).

## 5. The 18 Oct 09:49:41 refusal

- "No X-Signature header" (DB). Brandon: "No, that was not a test from our side." Origin
  unknown; we keep only the latest refusal, with no address. Nothing since.

## 6. CallSling's side (portal)

Read by Sol 12:03–12:12 after Stefan signed in (`../briefs/callsling-portal-2026-10-22/reply-2.md`):

- **Webhook Settings:** our URL; all ten boxes ticked (ALL Events; Calls, Incoming Call, Outbound
  Call; Text, Incoming Text, Outbound Text; Email, Incoming Email, Outgoing Email). No separate
  enabled switch, no extra scope. Nothing on our side of the settings is missing.
- **No delivery log in the portal** (Integrations, Reports, Calls, Text menus, Account, API Key,
  API and webhook docs, Automation Rules). The docs say CallSling logs each attempt's response
  and errors, so only support can read it.
- **Text Leads:** SMS 4732298, our test, the only text since 21 Oct in all 11 campaigns.
- **Calls since 21 Oct:** 43346176 (WB Roofing campaign, Flying Cow's number; Missed, 0 s) and
  43349111 (RoyalBully Agency; no-answer, 0 s), both "Inbound call", no recording, no status
  history shown. 43349111's caller history lists our busy tests 43335944 and 43335963.
- Account time zone is set to Central, yet RoyalBully Agency's times read as Eastern (07:54 for
  11:54 UTC); Art HVAC's and WB Roofing's read as Central. Times per company (inference).
