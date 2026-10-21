Status: **complete**.

| Call ID | Portal date and time | Status | Duration | How matched |
|---|---|---|---|---|
| [42471533](https://callsling.com/call-detail-42471533) | 19-Jan-2026 12:57 | completed | 225s / 00:03:45 | Anderson Plumbing, date and duration; ID in detail URL and report’s recording address |
| [43336926](https://callsling.com/call-detail-43336926) | 18-Oct-2026 11:37 | completed | 16s / 00:00:16 | Portal company **Art HVAC**, tracking ID **20172885**, date and duration; ID in detail URL and report’s recording address |
| [43335931](https://callsling.com/call-detail-43335931) | 17-Oct-2026 12:31 | completed | 3s / 00:00:03 | RoyalBully Agency, date and duration; ID in detail URL and report’s recording address |

**Observed:** All three portal timestamps match the supplied API values through the minute. The portal displayed no seconds.

**Time zone:** [Account → User information → TimeZone](https://callsling.com/account) selected **“(GMT-06:00)-Central Time (US & Canada)”**. No time zone appeared beside the call timestamps or the report’s “DATE & TIME” heading.

**Company discrepancy:** Tracking ID 20172885 belongs to **Art HVAC** in the report. The separate **Art Electric & HVAC** campaign showed zero calls for October 18 with its available tracking source selected.

**Coverage:** Examined the three detail pages and daily reports containing four Anderson calls, one Art HVAC call and three RoyalBully calls.

**Reading:** The API appears to share the portal’s Central-configured wall time. This does not establish a fixed UTC−06:00 offset or daylight-saving behavior.

The new tab worked with signed-in access and was closed. No existing tabs were accessed.