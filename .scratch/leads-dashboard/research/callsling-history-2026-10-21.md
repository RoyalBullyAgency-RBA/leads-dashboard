# CallSling history copy: checked 2026-10-21 (#65)

The server pull of 2026-10-20 18:07–18:37 UTC (`/root/callsling-history-2026-10-21` on
`server.royalbully.net`; brief and scripts in
`.scratch/leads-dashboard/briefs/callsling-history-pull-2026-10-21/`), brought home and checked.
Counts and checks only; the data is in the gitignored
`.scratch/leads-dashboard/callsling-history-2026-10-21/`.

Who did what: Claude downloaded and hash-checked over SSH, probed the recording addresses from
the server, and ran the recordings retry (Stefan's go-ahead, 2026-10-21). Sol checked the counts,
times, texts and recordings on the local copy (`briefs/65-history-check/reply-files.md`) and
read three calls in CallSling's portal (`reply-portal-resume.md`). Claude re-derived the time
zone, recording-address and size findings independently before writing this.

## The copy

- `server/` is the server folder byte for byte: 1,249 files, each one's sha256 equal to the
  server's (`server-sha256.txt`). The 38 API pages match `manifest.jsonl` (sha256 and bytes),
  the 2 recordings saved then match `recordings-manifest.jsonl`, and the 1,200 recording pages
  match its byte counts.
- `webhook-calls-2026-10-21.json`: the 8 webhook deliveries Lovable Cloud holds (2026-10-17 to
  2026-10-20), IDs, times and statuses only.
- The retry's recordings (below) came home the same way: the server then held 2,433 files,
  each one's sha256 equal to the local copy's (`server-sha256-after-retry.txt`); none of the
  first 1,249 had changed. The 1,181 new recordings match `recordings-retry1-manifest.jsonl`.

## Counts against 2026-10-20

Every page from 1 to `total_pages` is there, HTTP 200, `status: success`; rows add up to
`total_records`; IDs are distinct across pages.

| Endpoint | 2026-10-20 | This copy |
|---|---:|---:|
| tracking-numbers | 43 (15 Active) | 43 (15 Active) |
| all-companies | 23 | 23 |
| all-campaigns | 0 (first pass) | 24 |
| blocked-numbers | — | 11 rows, 10 distinct (rows 9 and 10 identical) |
| all-calls | 1,946 | 1,947 (20 pages) |
| all-text | 1,222 | 1,222 (13 pages) |

- The one extra call is 43342953, 2026-10-20 11:14:58, newer than 2026-10-20's newest
  (43340954). Active-number calls 1,631 → 1,632; Inactive stay 315.
- The oldest calls are still there: 42228740 (2025-10-28 10:00:54) and 42229100
  (2025-10-28 09:42:10). The 1,626 export IDs still match the API exactly.
- `all-campaigns` returned 0 in 2026-10-20's first pass and 24 here; not explained.

## `call_date` is in the campaign's time zone, not always Eastern

- `all-campaigns` has a `time_zone` per campaign: 21 `US/Central`, 3 `America/New_York`.
  A call's campaign comes from its `tracking_number_id` (`tracking-numbers`). By that join,
  1,622 calls are Central and 325 Eastern.
- All 8 webhook calls have the same `call_date` in the API and the webhook. Read in the
  campaign's zone, `call_date` + the webhook's duration lands within 0–6 s of the webhook's Unix
  `timestamp`; read as Eastern, the 7 Central calls are about an hour off (3,623–4,135 s).
  RoyalBully Agency (campaign `America/New_York`) is the one Eastern call.
- The webhook's `timestamp` is the end of the call: 1–2 s before `received_at`.
- CallSling's portal shows the same wall time. Its export's `Date & Time` equals `call_date` to
  the minute for all 1,626 shared calls (682 of them Nov 2025–Mar 2026). Read live on
  2026-10-21, the portal showed 42471533 (Anderson Plumbing, winter) at 19-Jan-2026 12:57,
  43336926 at 18-Oct-2026 11:37 and 43335931 (RoyalBully Agency) at 17-Oct-2026 12:31: each
  equal to `call_date`. The account's own TimeZone setting is "(GMT-06:00)-Central Time", yet
  the Eastern campaign's call shows its Eastern time, so the portal follows the campaign too.
- Not settled: a winter call's UTC start. The portal and the API agree, but neither gives an
  offset, and no webhook call is from winter. Read as `US/Central`, 42471533 started
  2026-01-19 18:57:24Z. S3's `Last-Modified` can't settle it: recordings are copied to S3 in a
  batch hours later (43340954 ended 2026-10-19 21:47Z, copied 2026-10-20 13:03Z).
- Not checked: `text_date`'s zone (no webhook texts to compare). The campaign's zone is the
  likely reading.

So: when #64 loads the history, convert `call_date` with the call's campaign `time_zone`,
through its tracking number. The app today times calls by the webhook's Unix `timestamp`, so
nothing shown now is off.

## Texts

- `text_type` has one value: `Incoming`, all 1,222. No field marks a text as sent by the
  Client, replied to or delivered. Fields: `text_id`, `text_date`, `company_id`, `campaign_id`,
  `tracking_number_id`, `tracking_phone_number`, `sender_*` (number, city, state, country),
  `text_body`.
- By company: RoyalBully Agency 385, Anderson Plumbing 130, Flying Cow Roofing 105, North Dallas Roofing 25,
  Art Electric & HVAC 17, Trake Construction 6, Nu Sunn 2, Mobile Monkeys Garage 2, and 550 on tracking numbers
  with no company (`company_id` 0). By year: 2023 48, 2024 208, 2025 671, 2026 295.
- How a person who only texted counts in the headline is asked in #77.

## Recordings

- **The 2026-10-20 run's 1,198 failures were the script's fault, not expiry.** On all 1,200
  recording pages, the first `<audio>` tag is inside an HTML comment and points at
  `<address>.wav`; the live player's `<source>` is the same address without `.wav`.
  `recordings.py` took the commented one.
- Addresses: 1,181 on CallSling's S3 bucket (`https://<bucket>.s3.amazonaws.com/<id>`), 19 on
  Twilio (`https://api.twilio.com/2010-04-01/Accounts/<account>/Recordings/<id>`). No query
  string, token or expiry.
- Probe from the server, 2026-10-21 about 13:21 UTC: the live S3 address answered 200 for the oldest
  (42229129, 2025-10-28), a March (42619723) and the newest S3 call (43340954); the `.wav`
  form 404 for each. For two failed Twilio calls (42255294, 42863626) both forms answered 404.
- **No sign-in is needed.** The recording page and the audio download with no cookie, key or
  `Referer`. Anyone with a call's recording link can play it.
- Retry, 2026-10-21 (`recordings-retry1.py`, live address, one request a second,
  13:23–13:57 UTC): **1,181 saved, 17 failed (404)**. Every S3 recording downloaded; the 17
  failures are all Twilio (Nov 2025 to May 2026; 15 `completed`, 2 `Recording`; 926 s in all).
  With the 2 saved on 2026-10-20, **1,183 of the 1,200 recordings are kept**, all WAV.
- Size: the WAVs are 8 kHz 16-bit mono, about 16.9 KB a second. The 1,200 calls with a
  recording add up to 108,488 s (1,808 min): about 1.74–1.83 GB. The 1,183 kept total
  **1,725,498,986 bytes (1.73 GB)**.
- Hypothesis: CallSling records on Twilio and copies to S3 about a day later, deleting Twilio's
  copy, which is why only the newest calls were still on Twilio.

## Still open

- A winter call's UTC start (above).
- `text_date`'s time zone.
- Why `all-campaigns` was empty on 2026-10-20's first pass.
