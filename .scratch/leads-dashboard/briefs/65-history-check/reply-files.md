Status: **complete — local audit**. No files changed, network requests made, or browser tabs opened.

## 1. Counts and completeness

**Facts**

I read both scripts before checking their output. I independently parsed all 38 API responses, checked pagination and uniqueness, and verified their hashes against `manifest.jsonl`.

| Paged endpoint | Pages present / expected | Rows / `total_records` | Distinct IDs |
|---|---:|---:|---:|
| `tracking-numbers` | 1 / 1 | 43 / 43 | 43 |
| `all-companies` | 1 / 1 | 23 / 23 | 23 |
| `all-campaigns` | 1 / 1 | 24 / 24 | 24 |
| `blocked-numbers` | 1 / 1 | 11 / 11 | No ID field; 10 distinct number values |
| `all-calls` | 20 / 20 | 1,947 / 1,947 | 1,947 |
| `all-text` | 13 / 13 | 1,222 / 1,222 | 1,222 |

Every response was HTTP **200**, with `status: success`. Page numbers and totals were consistent throughout. Calls contain `19 × 100 + 47` rows; texts contain `12 × 100 + 22`.

The exception to uniqueness is in the source data: `blocked-numbers` rows **9 and 10 are identical**. Its count is complete, but its 11 rows represent 10 distinct values. The nonpaged `statistics` response also succeeded and reports **1,947 calls**.

Compared with the earlier October 20 pass:

- Tracking numbers remain **43**: 15 Active, 28 Inactive. Companies remain **23**.
- Calls increased **1,946 → 1,947**. Call **43342953**, dated **2026-10-20 11:14:58**, is newer than the previous maximum ID, 43340954. Active-number calls increased **1,631 → 1,632**; inactive-number calls remain **315**.
- Texts remain **1,222**, with the same reported date and ID boundaries.
- Both oldest IDs remain: **42228740 — 2025-10-28 10:00:54** and **42229100 — 2025-10-28 09:42:10**.
- All **1,626** export IDs still match the API exactly. Their sorted-ID hash matches the earlier recorded hash.
- The earlier first-pass note reported zero campaigns; this copy contains **24**. The supplied earlier evidence does not explain that discrepancy.

Evidence: [request manifest](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/manifest.jsonl:1), [newest calls](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/all-calls/page-001.json:1), [oldest calls](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/all-calls/page-020.json:1), [earlier comparison](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/research/callsling-api-2026-10-20.md:91).

**Reading — high confidence:** this is a complete copy of the pages those endpoints returned. There is no observed loss of either oldest call. The additional call explains the call-count increase. A full earlier ID list was not supplied, so unchanged totals alone cannot prove that every inactive call or text remained identical. Neither snapshot establishes a retention policy.

## 2. What time zone `call_date` is in

**Facts**

**It is not Eastern for every call.** All eight webhook `call_date` values exactly equal their corresponding API values.

The following dates are in **2026**; UTC times fall on the same date shown.

| Call ID | Shared API/webhook `call_date` | Unix timestamp → UTC | `received_at`, UTC |
|---|---|---|---|
| 43335931 | 10-17 12:31:09 | 1792254678 → 16:31:18 | 16:31:19.916874 |
| 43336926 | 10-18 11:37:05 | 1792341470 → 16:37:50 | 16:37:51.393941 |
| 43338422 | 10-19 09:08:59 | 1792418964 → 14:09:24 | 14:09:25.552159 |
| 43339138 | 10-19 10:57:16 | 1792425483 → 15:58:03 | 15:58:04.577145 |
| 43339250 | 10-19 11:16:10 | 1792427105 → 16:25:05 | 16:25:05.950127 |
| 43340541 | 10-19 15:08:22 | 1792440575 → 20:09:35 | 20:09:36.920893 |
| 43340954 | 10-19 16:46:49 | 1792446475 → 21:47:55 | 21:47:56.486371 |
| 43342953 | 10-20 11:14:58 | 1792512921 → 16:15:21 | 16:15:22.265436 |

In October, New York is UTC−4 and Central is UTC−5. Here is each calculation; durations and residuals are seconds.

| Call ID | Eastern interpretation: UTC start; Unix minus start | Fitting calculation to Unix UTC | API / webhook duration |
|---|---|---|---:|
| 43335931 | 16:31:09; **9** | Eastern: 16:31:09 + 3 + 6 = **16:31:18** | 3 / absent |
| 43336926 | 15:37:05; **3,645** | Central: 16:37:05 + 44 + 1 = **16:37:50** | 16 / 44 |
| 43338422 | 13:08:59; **3,625** | Central: 14:08:59 + 25 = **14:09:24** | 0 / 25 |
| 43339138 | 14:57:16; **3,647** | Central: 15:57:16 + 45 + 2 = **15:58:03** | 43 / 45 |
| 43339250 | 15:16:10; **4,135** | Central: 16:16:10 + 535 = **16:25:05** | 525 / 535 |
| 43340541 | 19:08:22; **3,673** | Central: 20:08:22 + 73 = **20:09:35** | 64 / 73 |
| 43340954 | 20:46:49; **3,666** | Central: 21:46:49 + 64 + 2 = **21:47:55** | 60 / 64 |
| 43342953 | 15:14:58; **3,623** | Central: 16:14:58 + 23 = **16:15:21** | 14 / 23 |

Arrival minus Unix time is, respectively, **1.916874, 1.393941, 1.552159, 1.577145, 0.950127, 1.920893, 1.486371 and 1.265436 seconds**. That fits a timestamp generated around call completion, followed by delivery.

Durations are not interchangeable between sources. Call **43338422** also changes from webhook `completed`, 25 seconds to API `Missed`, zero seconds.

The tracking-to-campaign joins explain the observed zones:

| Tracking ID | Company ID | Campaign ID | Campaign `time_zone` |
|---|---|---|---|
| 20165050 | 36147 | 13074392 | `America/New_York` |
| 20172885 | 43605 | 13082801 | `US/Central` |
| 20172535 | 43373 | 13082531 | `US/Central` |
| 20172736 | 43497 | 13082681 | `US/Central` |
| 20170525 | 42140 | 13080964 | `US/Central` |

Every field present across the three configuration endpoints:

- `all-companies`: `company_email`, `company_id`, `company_name`, `online_access`, `status`.
- `tracking-numbers`: `campaign_id`, `company_id`, `number_status`, `tracking_number_id`, `tracking_phone_number`.
- `all-campaigns`: `campaign_id`, `campaign_name`, `company_id`, `status`, **`time_zone`**.

There are **21 Central campaigns and three New York campaigns**. Joining all calls through their tracking IDs assigns **1,622 calls to Central** and **325 to New York**.

**Portal export comparison:** the export carries call IDs inside its `Recording` column, shaped `https://<host>/recording-<call_id>`. All **1,626 rows** join uniquely, and every `Date & Time` equals API `call_date` **to the minute**; the CSV omits seconds.

This includes **682 matches during November 2025–March 2026** and **115 during July 2026**. Examples:

| Call ID | API | Portal export |
|---|---|---|
| 42471533 | 2026-01-19 12:57:24 | 19-Jan-2026 12:57 |
| 43086715 | 2026-07-28 15:52:43 | 28-Jul-2026 15:52 |
| 43336926 | 2026-10-18 11:37:05 | 18-Oct-2026 11:37 |
| 43335931 | 2026-10-17 12:31:09 | 17-Oct-2026 12:31 |

Evidence: [eight webhook deliveries](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/webhook-calls-2026-10-21.json:3), [campaign configuration](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/all-campaigns/page-001.json:1), [portal export](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-export/call-reports-all-2020-01-01_2026-10-19.csv:2).

**Reading:** **high confidence** that these eight calls use the campaign’s local zone. Campaign is the only endpoint exposing a zone field. Company and campaign are correlated here: no identified company spans differently timed campaigns, so these examples cannot independently distinguish those two influences.

Confidence is **moderate for applying current campaign settings throughout history**. Matching winter portal clocks does not independently establish their UTC offset. The most useful single outstanding check is an authoritative UTC start for winter call **42471533**: Central standard time predicts **2026-01-19 18:57:24Z**. That would test the winter/DST interpretation directly.

## 3. Text types

**Facts**

The only `text_type` value is **`Incoming`: 1,222**.

Other fields are:

- Identity/time: `text_id`, `text_date`.
- Attribution: `company_id`, `campaign_id`, `tracking_number_id`, `tracking_phone_number`.
- Sender metadata: `sender_phone_number`, `sender_city`, `sender_state`, `sender_country`.
- Content: `text_body`.

There is **no separate direction, delivery-status, sending-user or Client-authorship field**. All 1,222 texts have campaign and tracking IDs; every campaign ID agrees with the tracking-number mapping. They span **14 campaigns**.

| Company ID | 2023 | 2024 | 2025 | 2026 | Total |
|---|---:|---:|---:|---:|---:|
| 0 / unassigned | 45 | 112 | 388 | 5 | 550 |
| 36147 | 3 | 96 | 198 | 88 | 385 |
| 42140 | 0 | 0 | 81 | 49 | 130 |
| 42393 | 0 | 0 | 4 | 21 | 25 |
| 43220 | 0 | 0 | 0 | 2 | 2 |
| 43260 | 0 | 0 | 0 | 2 | 2 |
| 43373 | 0 | 0 | 0 | 105 | 105 |
| 43497 | 0 | 0 | 0 | 6 | 6 |
| 43605 | 0 | 0 | 0 | 17 | 17 |
| **Total** | **48** | **208** | **671** | **295** | **1,222** |

Company `0` is absent from `all-companies`; those 550 texts map to tracking records with null company IDs. The other **15 listed companies have zero texts** in this response.

Text dates run **2023-08-29 12:24:11 → 2026-10-18 11:04:05**.

Evidence: all 13 `all-text/page-NNN.json` files, enumerated in [manifest lines beginning at 26](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/manifest.jsonl:26).

**Reading — high confidence:** nothing returned marks a text as sent by the Client. This establishes the contents of this endpoint copy; it does not establish whether outgoing texts exist elsewhere in CallSling.

## 4. Recordings

**Facts**

All **1,200** recording-bearing calls appear exactly once in both the todo list and recording manifest, in the expected order.

- All recording pages returned **200** and contain an audio player, without a sign-in form or error message.
- **1,198** attempted audio addresses returned **404**, with XML content types.
- **Two** returned valid WAV files; both hashes match their manifest entries.

The crucial script defect is confirmed on **every saved page**:

1. Its regex selects an `<audio>` tag **inside an HTML comment**.
2. That commented address ends in **`.wav`**.
3. Both active `<source>` elements use the same address **without `.wav`**.
4. The script never tried that active, extensionless address.

Evidence: [selection code](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/recordings.py:38), [representative failed player page](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/recordings/42471533.page.html:12).

The fetched addresses divide into:

| Host service | Attempted shape | Attempts | Saved / failed |
|---|---|---:|---:|
| Amazon S3 | `https://<bucket>.s3.amazonaws.com/<recording-id>.wav` | 1,181 | 0 / 1,181 |
| Twilio API | `https://<host>/2010-04-01/Accounts/<account-id>/Recordings/<recording-id>.wav` | 19 | 2 / 17 |

All are HTTPS, without query parameters, embedded credentials, signatures or explicit expiry values. The opaque account/recording IDs are resource identifiers; the static API-version date is not an expiry. The visible player uses the same shapes with `.wav` removed.

By joined call month:

| Month | Saved | Failed |
|---|---:|---:|
| 2025-10 | 0 | 33 |
| 2025-11 | 0 | 202 |
| 2025-12 | 0 | 166 |
| 2026-01 | 0 | 104 |
| 2026-02 | 0 | 81 |
| 2026-03 | 0 | 98 |
| 2026-04 | 0 | 91 |
| 2026-05 | 1 | 65 |
| 2026-06 | 0 | 59 |
| 2026-07 | 0 | 75 |
| 2026-08 | 0 | 78 |
| 2026-09 | 0 | 113 |
| 2026-10 | 1 | 33 |

Failures span **21 tracking IDs**, durations **0–1,200 seconds**, and statuses **1,187 `completed`, 10 `Recording`, one `recording`**. Nine failed calls have zero duration.

| Saved call | Call date | Tracking ID | Duration / status | Bytes | Attempt began, UTC |
|---|---|---|---|---:|---|
| 42875114 | 2026-05-22 10:23:47 | 20165055 | 10 s / `completed` | 172,524 | #816, 18:30:00 |
| 43342953 | 2026-10-20 11:14:58 | 20170525 | 14 s / `completed` | 233,004 | #1,200, 18:37:10 |

Both attempt dates are **2026-10-20**. Their tracking IDs also have **159** and **511 failures**, respectively; neither tracking ID nor completed status distinguishes success.

The run’s first and last attempts are **1,343 seconds apart**. Attempt gaps are one or two seconds. Successes occurred late, surrounded by failures; the last request succeeded. There were no recorded 429 responses.

The script sent no cookie, API key or `Referer`. Therefore **all player pages and these two WAVs were accessible without a CallSling sign-in**. That does not prove every failed resource was publicly accessible. Python’s standard client already follows ordinary redirects; redirect destinations and response headers were not retained.

**Size calculation**

- Saved: **172,524 + 233,004 = 405,528 bytes**.
- WAVs: mono, 8 kHz, 16-bit PCM; actual audio lengths **10.78** and **14.56 seconds**.
- Measured rates against API duration: **17,252.4** and **16,643.14 bytes/second**.
- Weighted rate: **405,528 ÷ 24 = 16,897 bytes/second**.
- All 1,200 calls total **108,488 API seconds**.
- Estimate: **108,488 × 16,897 = 1,833,121,736 bytes**, about **1.83 GB**.
- Using the measured format’s exact PCM rate gives **1,735,808,000 bytes**, about **1.74 GB**, before headers and duration differences.

The estimate assumes the remaining recordings use comparable encoding.

Evidence: [recording manifest, first success](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/callsling-history-2026-10-21/server/recordings-manifest.jsonl:816); second success is line 1,200. WAV headers and file sizes were read locally.

**Reading and proposed test**

- **Certain:** the downloader fetched commented addresses instead of the visible player’s addresses.
- **Moderate confidence:** that address difference explains much of the failure pattern, particularly S3. It remains untested.
- **Low confidence in expiry as the explanation:** there is no explicit URL expiry, and a May recording succeeded. The evidence also gives little support to run speed or order causing the failures.

**The single most useful fetch is the active extensionless source from failed call 42471533’s saved page**, using the same server and `User-Agent`. A **200** would demonstrate available audio and a broken address selection. Another **404 would not, by itself, prove expiry**.

A proposed retry should parse active HTML sources while ignoring comments, preserve their literal addresses, and retain response headers, final URLs and error bodies. If the extensionless request still fails, separately test a fresh page request with cookie preservation and a `Referer`. Ordinary redirect following is already enabled. None of these tests was run.

**What I couldn’t check and why:** the local files cannot establish winter UTC offsets, historical campaign-setting changes, the full earlier ID sets, or why the earlier campaign request returned zero. Failed audio bodies and response headers were not saved, so their precise error reasons are unavailable. Recording recovery, cookies, referrers and expiry require new fetches, excluded by this read-only local assignment.