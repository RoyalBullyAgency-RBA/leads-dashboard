# CallSling API from the WHM server, real key: read 2026-10-20

Source: Sol (gpt-6.1-sol), WHM Terminal on `server.royalbully.net` (173.214.169.34), ~11:40–11:45
UTC; script and full output in the gitignored
`.scratch/leads-dashboard/briefs/callsling-api-key-test-2026-10-20/` (brief.md, reply.md).
Stefan typed the key at a hidden prompt. The previous key showed up in a Codex session log
during the first attempt, so Stefan regenerated it in CallSling and updated Lovable's
`CALLSLING_API_KEY` the same day; the second pass used the new key.

## Observed

- **The key works from the server.** `all-companies`, `tracking-numbers` and `all-calls`
  answered `status: success`. `all-campaigns` returned 0 campaigns.
- `tracking-numbers`: 43 numbers, 15 `Active`, 28 `Inactive`. `all-companies`: 23 companies.
  13 of the inactive numbers have a `company_id` that `all-companies` doesn't list.
- `all-calls`, `date_range: all_time`, no `tracking_number_id`, `per_page: 100`: reported
  **`total_records` 1946, `total_pages` 20**. Calls from many tracking numbers come back in one
  paged request.
- Pages 1–15 fetched: 1,500 rows, 1,500 distinct `call_id`s, no duplicates across pages.
  Dates 2025-12-16 15:01:16 (42387607) to 2026-10-19 16:46:49 (43340954). Page 16:
  `{"code":1013,"message":"Rate limit exceeded. Please try again later."}`. Every request after
  that: `{"code":1014,"message":"Rate limit exceeded. Please try after 10 minutes."}`.
  18 requests had succeeded, 0.5 s apart.
- `all-text`: not tested (rate limit 1014).
- Fields per call: `call_date`, `call_duration`, `call_id`, `call_status`, `caller_city`,
  `caller_country`, `caller_phone_number`, `caller_state`, `recording_url`,
  `tracking_number_id`, `tracking_phone_number`.
- `call_status` values seen: `completed`, `no-answer`, `failed`, `busy`, `''`, `Recording`,
  `recording`, `Missed`.
- Spot checks:

  | call_id | API | Export / webhook |
  |---|---|---|
  | 43335931 | 2026-10-17 12:31:09, completed, 3 s | export: completed, 3 s |
  | 43335944 | 12:40:48, busy, 0 s | export: busy; webhook never sent |
  | 43335963 | 12:58:53, busy, 0 s | export: busy; webhook never sent |
  | 43336926 | 2026-10-18 11:37:05, completed, 16 s | export: completed, 16 |
  | 43338422 | 2026-10-19 09:08:59, **Missed, 0 s** | portal: Missed, 0 s; webhook said completed, 25 s |

- Portal, Call Reports, All Campaigns, 11:44:30 UTC: **"1631 calls from 01/01/2020 to
  10/20/2026"**; the report URL carried 15 `source[]` tracking IDs. Text Leads with All
  Campaigns redirected to `/home`, "Please Select Campaign."

## Compared with the 2026-10-19 export (Claude, from the local CSV)

- Export calls with `call_id` ≥ 42387607 (the API's oldest fetched): **1,406**, the same as the
  export rows dated on or after 2025-12-16 15:01.
- The API's calls in that span on the **15 Active tracking numbers** add up to **1,406** too, and
  match per company:

  | Export company | Export | API tracking numbers (calls) |
  |---|---|---|
  | Anderson Plumbing | 443 | 20170525 (438), 20172074 (2), 20172075 (3) |
  | WB Roofing | 371 | 20172535 (316), 20172534 (55): `company_name` "Flying Cow Roofing" |
  | RoyalBully Agency | 275 | 20165055 (184), 20165050 (91) |
  | Nu Sunn | 166 | 20172263 (166) |
  | North Dallas Roofing Camp | 78 | 20170926 (65), 20172880 (13): "North Dallas Roofing" |
  | Trake Construction | 46 | 20172736 (46) |
  | Art HVAC | 20 | 20172885 (20): "Art Electric & HVAC" |
  | Johns Roofing | 4 | 20172944 (4) |
  | Drainiacz | 2 | 20172946 (2) |
  | Art Electric & HVAC | 1 | 20172815 (1) |

- The other 89 API calls in that span are on **Inactive** numbers, which the portal export
  leaves out (e.g. 20170334: 58 calls, no company listed; 20172330, Mobile Monkeys Garage: 6).
- The match is by count per tracking number, not by ID: the script's ID hash covered all
  tracking numbers, so it can't be compared with the export's.

## Hypotheses (unverified)

- The portal's "All Campaigns" means the 15 Active numbers; the API's 1,946 includes Inactive
  numbers' calls. That would explain 1,946 vs 1,631.
- Pages are newest first, so the 446 unfetched rows are older than 2025-12-16. The export has
  220 older calls on Active numbers (back to 2025-10-28); the rest would be Inactive numbers'
  calls, possibly older.
- The rate limit is about 18 requests in a short burst, then a 10-minute lockout. The window
  and limit aren't known.

## Still open

- Pages 16–20 (446 calls): whether they hold every remaining export call (IDs 42229100 and
  42229129 are the oldest two) and how far back the API goes.
- An exact ID match for the Active numbers.
- `all-text`: count, fields, and whether a text has an ID or a date.

## Second pass, ~11:59–12:05 UTC (Sol; `brief-2.md`, `reply-2.md`)

Same server, Stefan's new key, one request every 10 s. **No rate-limit errors.** Every fetch
complete.

- `tracking-numbers`: 43, 15 Active.
- `all-calls`, `all_time`, no `tracking_number_id`: **1,946 rows over 20 pages, 1,946 distinct
  `call_id`s**, none duplicated across pages. Oldest: 42228740, 2025-10-28 10:00:54 (Inactive
  20169000); 42229100, 2025-10-28 09:42:10 (Active 20170926). Newest: 43340954.
- Active-number calls: **1,631**, the portal's "1631 calls from 01/01/2020 to 10/20/2026"
  exactly. Inactive-number calls: 315.
- **Exact match with the export:** Active-number `call_id`s in 42229100..43336926: **1,626**,
  sha256 of the sorted, comma-joined IDs
  `da6361a3be03c0948b9f0651b0f9bbee075e4598b87a1825b47def3506a93d1e`. The same hash of the
  export's 1,626 IDs (Claude, from the local CSV): identical. The other 5 Active calls are
  newer than the export.
- Per tracking number, the oldest call is 2025-10-28 for every number active then; nothing
  older comes back for any number.
- `all-text`, `all_time`: **1,222 rows over 13 pages**. Fields: `campaign_id`, `company_id`,
  `sender_city`, `sender_country`, `sender_phone_number`, `sender_state`, `text_body`,
  `text_date`, `text_id`, `text_type`, `tracking_number_id`, `tracking_phone_number`.
  `text_id`: 1,222 distinct, 3152459..4727866. `text_date`: 2023-08-29 12:24:11 to
  2026-10-18 11:04:05.

### Reading

- Fact: the API holds every call the portal export holds, by ID, plus 315 on Inactive numbers.
- Fact: texts have a unique `text_id` and a `text_date`, so they can be de-duplicated.
- Hypothesis: calls go back exactly one year (2025-10-28 on 2026-10-20) while texts go back to
  2023, so CallSling may keep calls for a rolling 12 months. If so, the oldest calls drop off
  daily. Unverified.
- 18 requests 0.5 s apart tripped the limit; 37 requests 10 s apart did not.
