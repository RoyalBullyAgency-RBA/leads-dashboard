# CallSling Call Reports export, read 2026-10-19

Exported by Claude in Chrome (session `b82f1b9e`, Stefan's yes) from `callsling.com/call-reports`
→ `modern-report.php?report=call-reports`. The file holds callers' numbers, so it stays local in
`.scratch/leads-dashboard/callsling-export/` (gitignored `*`); only its shape is recorded here.

## How it was exported

- Filter form (GET `modern-report.php`): `comp=all` (All Campaigns), Start 01/01/2020, End
  10/19/2026, Status All, Duration All. The form only sends the ticked tracking numbers
  (`source[]`), and it starts with the selected campaign's numbers ticked, so **Check All** is
  needed: 15 tracking numbers, IDs 20165050, 20165055, 20170525, 20170926, 20172074, 20172075,
  20172263, 20172534, 20172535, 20172736, 20172815, 20172880, 20172885, 20172944, 20172946.
- Page said "1626 calls from 01/01/2020 to 10/19/2026". The CSV link downloaded
  `call-reports-10-18-2026.csv` (260,733 bytes; the name carries yesterday's date), saved as
  `call-reports-all-2020-01-01_2026-10-19.csv`.
- Side effect: the portal's header campaign picker now shows "All Campaigns" (was "WB Roofing").
- Campaign picker values (option value = campaign ID): Anderson Plumbing 13080964, Art HVAC
  13082801, Drainiacz 13082853, Johns Roofing 13082851, Mobile Monkeys Garage 13082399, North
  Dallas Roofing Camp 13081252, Nu Sunn 13082339, RoyalBully Agency 13074392, Trake Construction
  13082681, WB Roofing 13082531, plus Art Electric & HVAC (value redacted by the browser tool;
  13082737 in `callsling-2026-10-18.md`). Groups exist: Andersons 433, Curry's 432, Giovannis 431.

## The file

- UTF-8, no BOM, LF line endings, every field quoted. 1,626 rows, all 11 columns wide, no two rows
  identical.
- Header: `Company, Source, Date & Time, Caller Number, Tracking Number, Location, Call Status,
  Duration, Tag, Recording, Notes`.
- **Company holds the campaign name, not the CallSling company** ("WB Roofing", not Flying Cow
  Roofing). Rows per value: Anderson Plumbing 573, WB Roofing 371, RoyalBully Agency 302, Nu Sunn
  166, North Dallas Roofing Camp 141, Trake Construction 46, Art HVAC 20, Johns Roofing 4,
  Drainiacz 2, Art Electric & HVAC 1. Mobile Monkeys Garage has none.
- Source: the tracking number's Source label. Google Organic 1312, Google GBP 166, AI Agent - FB
  106, Main Number 20, Homebase Roofing 13, Facebook 7, Google Adwords 2.
- Date & Time: `DD-Mon-YYYY HH:MM`, no timezone, no seconds. It is **US Eastern**: the outbound
  test call delivered by webhook at 16:31 UTC on 2026-10-17 shows as `17-Oct-2026 12:31`.
  Oldest row 28-Oct-2025 09:42, newest 18-Oct-2026 11:37, despite the 2020 start date asked for.
- Caller Number: `(999) 999-9999` (1615) or `9(999) 999-9999` (11, a leading country code).
- Tracking Number: 15 distinct, `(999) 999-9999`.
- Location: empty 122; otherwise `ST` or `CITY, ST`.
- Call Status: completed 976, Missed 254, no-answer 179, empty 141, busy 42, failed 24,
  Recording 10.
- Duration: seconds as a whole number; empty 49.
- Tag: All 1505, Existing customer 55, Other 27, New Customer 21, Spam'ish 18.
- **Recording: every row has `https://callsling.com/recording-<n>`, all 1,626 distinct, and `<n>`
  is CallSling's `call_id`.** The webhook's `user.call` delivery of 2026-10-17 had `call_id`
  43335931 and `recording_url` `https://callsling.com/recording-43335931`; the CSV has that call
  once, as `recording-43335931` (RoyalBully Agency, Google Organic, 17-Oct-2026 12:31, completed,
  3 s). IDs in the file run 42229100 to 43336926.
- Notes: empty on 1566 rows; free text on the rest.
- No text messages: Call Reports is calls only.
