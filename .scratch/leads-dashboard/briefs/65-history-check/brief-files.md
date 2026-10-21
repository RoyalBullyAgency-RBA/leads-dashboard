# Check the CallSling history copy (#65): counts, call times, texts, recordings

Read-only work on files. Everything is local; you need no network and no browser.

On 2026-10-20 (18:07–18:37 UTC) a script on our server pulled every read-only CallSling API
endpoint, raw, and then tried to download every call recording. Claude downloaded the folder
to `callsling-history-2026-10-21/server/` (paths below are relative to your workdir,
`.scratch/leads-dashboard/`) and checked every file's sha256 against the server and the manifests:
all 1,249 match. The scripts that made it are `server/pull.py` and `server/recordings.py`; their
output is `server/pull.log` and `server/recordings.log`. Read the scripts before trusting
the logs.

Inputs:

- `callsling-history-2026-10-21/server/`: `<endpoint>/page-NNN.json` (raw API answers),
  `manifest.jsonl` (one row per request), `recordings-todo.json`, `recordings-manifest.jsonl`
  (one row per recording tried), `recordings/<call_id>.page.html` (the recording page each link
  returned) and `recordings/<call_id>.wav` (the 2 saved).
- `callsling-history-2026-10-21/webhook-calls-2026-10-21.json`: every delivery our CallSling
  webhook has received (8, from 2026-10-17 to 2026-10-20). `webhook_unix_ts` is the payload's
  `timestamp`; `received_at` is when our server stored it (UTC).
- `research/callsling-api-2026-10-20.md`: the counts from 2026-10-20's two passes.
- `callsling-export/call-reports-all-2020-01-01_2026-10-19.csv`: the portal's call export,
  2026-10-19. Its `Date & Time` is what the portal shows.

**Customer data rule:** your reply holds no phone number, caller place, text body, recording
link or audio address. Describe a link's shape with placeholders (`https://<host>/<path>?<param>=<…>`)
and name call IDs, dates, counts, statuses and sizes only.

## 1. Counts and completeness

Compare with 2026-10-20: 43 tracking numbers, 23 companies, at least 1,946 calls, at least
1,222 texts. For each paged endpoint, confirm every page from 1 to `total_pages` is present
with HTTP 200 and `status: success`, rows add up to `total_records`, and IDs are distinct across
pages. Explain any difference from 2026-10-20 by ID (e.g. which call is new, and its date).
Did the oldest calls on 2026-10-20 drop off since? (2026-10-20's oldest: 42228740 and 42229100,
2025-10-28.)

## 2. What time zone `call_date` is in

The question to answer: is `call_date` US Eastern for every call? For each of the 8 webhook
calls, find the same `call_id` in `all-calls`, compare the two `call_date`s, and compare
`call_date` read as America/New_York with the Unix timestamp and `received_at` (allow for the
webhook firing at the end of the call: `call_duration`). Show each row's arithmetic. If Eastern
doesn't fit every row, find what does, and whether it follows the tracking number, the company
(`tracking-numbers` maps numbers to companies) or something else in the data
(`all-companies`, `tracking-numbers` and `all-campaigns` may carry a time zone field: list every
field they have). Check whether the portal export's `Date & Time` equals the API's `call_date`
for the same calls, in summer and in winter (Nov 2025 to Mar 2026), matching calls by the IDs
the export carries (find where it carries them). Say how sure you are, and what single check
would settle what's left. A separate run is reading the portal for calls 42471533,
43336926 and 43335931; don't wait for it.

## 3. Text types

List every `text_type` value with counts, and every other field in `all-text` that tells texts
apart (direction, status, campaign). Is there anything that marks a text as sent by the Client
rather than received? Counts per company and per year are useful; no bodies.

## 4. Recordings

2 saved, 1,198 failed: the page answered 200 and the audio address in it answered 404. Find:

- what the failures have in common, and how the 2 saved differ: call dates (join on `call_id`
  from `all-calls`; by month), tracking number, duration, `call_status`, the audio address's
  shape (host, path pattern, query parameters, anything that looks like a signature, token or
  expiry), and the page's content (is it a player, an error, a sign-in page?);
- whether the order or speed of the run could explain it (when each saved one was fetched);
- whether a recording link needs a CallSling sign-in: the script sent no cookie or key, only a
  `User-Agent`;
- the total audio size: bytes saved, and an estimate for all 1,200 from the saved files'
  bytes per second and the calls' `call_duration`s;
- your best explanation, with how sure you are, and what a retry on the server should change to
  test it (e.g. a `Referer`, following a redirect, a cookie the page sets, an address built
  differently). Name the one fetch that would tell expiry apart from a broken fetch.

# Reply format

Status (complete / partial), then one section per numbered item: facts first (counts, IDs,
arithmetic), then your reading, kept separate, with how sure you are. End with what you
couldn't check and why.
