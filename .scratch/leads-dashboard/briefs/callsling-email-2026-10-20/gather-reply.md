Status: **partial** — all dated portal records were reviewed; two additional text replies have no displayed timestamp or separate ID.

Observed on **20-Oct-2026, through 10:26 UTC**. The examined pages did **not state a time zone**; event times below are copied without conversion.

**Calls:** [Call Reports](https://callsling.com/call-reports), All Campaigns, 17–20 October: **9 records, one page**. IDs link to inspected call details.

| Call ID | Date and time shown | Company / source | Caller number | Tracking number | Direction shown | Status | Duration, seconds |
|---|---|---|---|---|---|---|---:|
| [43335931](https://callsling.com/call-detail-43335931) | 17-Oct-2026 12:31 | RoyalBully Agency / Google Organic | 972-497-1148 | 972-846-9992 | Inbound¹ | completed | 3 |
| [43335944](https://callsling.com/call-detail-43335944) | 17-Oct-2026 12:40 | RoyalBully Agency / Google Organic | 469-238-1206 | 972-846-9992 | Inbound | busy | 0 |
| [43335963](https://callsling.com/call-detail-43335963) | 17-Oct-2026 12:58 | RoyalBully Agency / Google Organic | 469-238-1206 | 972-846-9992 | Inbound | busy | 0 |
| [43336926](https://callsling.com/call-detail-43336926) | 18-Oct-2026 11:37 | Art HVAC / Main Number | `6(148) 004-8181`² | 469-698-4304 | Inbound | completed | 16 |
| [43338422](https://callsling.com/call-detail-43338422) | 19-Oct-2026 09:08 | WB Roofing / Google Organic | 469-599-3424 | 469-208-7444 | Inbound | Missed | 0 |
| [43339138](https://callsling.com/call-detail-43339138) | 19-Oct-2026 10:57 | Trake Construction / AI Agent - FB | 817-894-2005 | 972-427-5294 | Inbound | completed | 43 |
| [43339250](https://callsling.com/call-detail-43339250) | 19-Oct-2026 11:16 | Anderson Plumbing / Google Organic | 469-861-4860 | 469-698-4469 | Inbound | completed | 525 |
| [43340541](https://callsling.com/call-detail-43340541) | 19-Oct-2026 15:08 | Anderson Plumbing / Google Organic | 469-727-0420 | 469-698-4469 | Inbound | completed | 64 |
| [43340954](https://callsling.com/call-detail-43340954) | 19-Oct-2026 16:46 | Trake Construction / AI Agent - FB | 214-519-3762 | 972-427-5294 | Inbound | completed | 60 |

¹ The detail heading says **“Inbound call”**, but its tag says **“outbound”**; direction is internally inconsistent.  
² Exact Call Reports formatting. Its detail page instead displays `48-004-8181`; I have not normalized it.

**Texts:** [Text Leads](https://callsling.com/text-leads), checked across all 11 campaigns: **4 dated records**.

| Text ID | Date and time shown | Campaign | Sender (“TEXT FROM”) | Tracking number | Direction label |
|---|---|---|---|---|---|
| 4727485 | 17-Oct-2026 12:37 | RoyalBully Agency | 469-238-1206 | 972-846-9992 | Not shown |
| 4727505 | 17-Oct-2026 12:58 | RoyalBully Agency | 469-238-1206 | 972-846-9992 | Not shown |
| 4727684 | 17-Oct-2026 15:53 | RoyalBully Agency | 719-355-8139 | 972-885-6222 | Not shown |
| 4727866 | 18-Oct-2026 11:04 | Art HVAC | 214-587-9379 | 469-698-4304 | Not shown |

The sender/tracking columns indicate incoming texts, but that is an **inference**, not an explicit direction label.

Expanded details for **4727485** also show two `Reply:` entries:

- “We have received your message and I will contact you right after I am done here.”
- “Test text from the Royal Bully leads dashboard (checking CallSling webhooks). No reply needed.”

Neither reply has a separate displayed ID or timestamp. Their inclusion in 17–20 October therefore remains uncertain.

**Absent from your supplied log:**

- **Calls 43335944 and 43335963:** both `busy`, zero seconds, shown as inbound, RoyalBully Agency / Google Organic; same caller and tracking number.
- **Texts 4727485, 4727505, 4727684 and 4727866:** all four dated text records; three RoyalBully Agency and one Art HVAC. They appear incoming based on the column labels.

**Material discrepancy:** CallSling shows **43338422 as `Missed`, zero seconds**, although the supplied webhook record classified it as `completed`. This prevents a blanket conclusion that every portal call marked missed was omitted.

**Webhook Settings:** [page inspected](https://callsling.com/webhook-settings), without editing.

URL shown:  
`https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-webhook`

Every displayed checkbox was ticked, with these exact labels:

- `ALL Events`
- `Calls` → `Incoming Call`, `Outbound Call`
- `Text` → `Incoming Text`, `Outbound Text`
- `Email` → `Incoming Email`, `Outgoing Email`

**Coverage and checks:** Calls used All Campaigns, no group restriction, all tracking numbers, all statuses and durations, and empty search. All nine detail pages were inspected. Text campaign pages covered 20 September–20 October; WB Roofing and Art HVAC were also narrowed to 17–20 October. No in-range dated texts appeared in Anderson Plumbing, Art Electric & HVAC, Drainiacz, Johns Roofing, Mobile Monkeys Garage, North Dallas Roofing Camp, Nu Sunn, Trake Construction or WB Roofing.

The campaign picker originally showed **WB Roofing** and was restored to **WB Roofing**, with its original Last 30 days dates. The one browser tab opened for this review was closed. No records or settings were changed, files downloaded, or delivery tests run.

**Remaining uncertainty:** Portal absence from the supplied log does not establish whether CallSling omitted delivery or delivery/logging failed elsewhere. Current checkbox settings also do not establish their historical state. I recommend asking support for delivery attempts and HTTP responses for the **two busy call IDs and four text IDs**, plus clarification of the status/direction discrepancies and timestamps/IDs for the two replies.