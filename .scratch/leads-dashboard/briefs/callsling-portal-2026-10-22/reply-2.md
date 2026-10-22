Status: **complete — read-only portal inspection.** Your test text is present as **SMS 4732298**. Webhook delivery itself remains unverified because I found no delivery-history view.

Inspected on **2026-10-22**, approximately **12:03–12:12 UTC**. The campaign picker was restored to **RoyalBully Agency**. All tabs I opened are closed.

On [Webhook Settings](https://callsling.com/webhook-settings), the portal showed:

| Field/control | As shown |
|---|---|
| Webhook URL | `https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-webhook` |
| Enabled | **No separate Enabled switch or indicator displayed.** URL populated; all event checkboxes ticked. |
| Campaign picker in page header | `RoyalBully Agency` |
| Additional webhook-specific campaign/company scope | None displayed |
| Signature key | No signature-key field displayed on this page |
| Other page control | Sidebar lock displayed `LOCKED` |
| Save | Present; untouched |

Every event/group label, preserving capitalization:

| Exact label | Ticked |
|---|---|
| ALL Events | Yes |
| Calls | Yes |
| Incoming Call | Yes |
| Outbound Call | Yes |
| Text | Yes |
| Incoming Text | Yes |
| Outbound Text | Yes |
| Email | Yes |
| Incoming Email | Yes |
| Outgoing Email | Yes |

The explanatory text reads:

- “You will receive call notifications on the webhook URL.”
- “You will receive text notifications on the webhook URL.”
- “You will receive email notifications on the webhook URL.”

The separate **Generate Signature Key** control was left untouched.

For **webhook deliveries since 2026-10-17**, no history view was found:

| Retrieved entries | Time | Event/notification type | Target URL | Response status | Error text |
|---|---|---|---|---|---|
| None accessible; total unknown | Unavailable | Unavailable | Unavailable | Unavailable | Unavailable |

I checked the **INTEGRATIONS**, **REPORTS**, **CALLS**, and **TEXT** menus; [Account](https://callsling.com/account); [API Key/integration page](https://callsling.com/api-key); [API Documentation](https://callsling.com/api/documents); Webhook Settings; [Webhook Documentation](https://callsling.com/webhook-document); its linked [payload reference](https://callsling.com/webhook/payload-documentation.html); and [Automation Rules](https://callsling.com/automation-rules).

This establishes **no history view found in those surfaces**, rather than no deliveries or no internal logs. The payload reference explicitly says delivery logging exists.

On [Text Leads](https://callsling.com/text-leads), **one text dated October 21 or later** was found:

| Date/time as shown | Campaign/company | Sender | Tracking number | Direction | ID |
|---|---|---|---|---|---|
| 22-Oct-2026 07:54 | RoyalBully Agency | 469-238-1206 | 972-846-9992 | Not explicitly displayed; incoming inferred from the columns | 4732298 |

Exact body:

> Webhook test from Royal Bully (automated, 22 Oct). Please ignore.

Expanded details additionally showed **Country: US; State: TX; City: PALMER**. Name and User Website were blank.

**This matches your test’s body, sender, tracking number, and date.** The portal shows **07:54**, whereas your supplied sending time is **11:54:17 UTC**; the text row supplies neither seconds nor a timezone. Account’s timezone field displayed **`(GMT-06:00)-Central Time (US & Canada)`**. I have preserved the displayed time without converting it.

The starting campaign selection was **RoyalBully Agency**, and it was restored. Text Leads used **Last 30 days**, **09/22/2026–10/22/2026**, with 14 displayed rows. Selecting **All Campaigns** returned Text Leads to the dashboard. I therefore checked each campaign’s dashboard **Recent Text Messages** summary to identify campaigns with recent texts:

| Campaign | Newest text shown |
|---|---|
| RoyalBully Agency | 22-Oct-2026 |
| Anderson Plumbing | 12-Oct-2026 |
| North Dallas Roofing Camp | 01-Oct-2026 |
| Nu Sunn | 24-Mar-2026 |
| Mobile Monkeys Garage | 27-May-2026 |
| WB Roofing | 14-Oct-2026 |
| Trake Construction | 08-Oct-2026 |
| Art Electric & HVAC | “No record to show.” |
| Art HVAC | 18-Oct-2026 |
| Johns Roofing | “No record to show.” |
| Drainiacz | “No record to show.” |

Only RoyalBully Agency’s summary contained a text in the requested range; its Text Leads page was examined directly.

On [Calls](https://callsling.com/calls), with **All Campaigns** selected, these were the **two calls dated October 21 or later**:

| Date/time as shown | Campaign/company | Caller | Tracking number | Direction from detail | Status | Duration from detail | Call ID |
|---|---|---|---|---|---|---|---|
| 22-Oct-2026 07:32 | RoyalBully Agency | List: **146-923-81206**; detail: **469-238-1206** | 972-846-9992 | Inbound call | no-answer | 00:00:00 | [43349111](https://callsling.com/call-detail-43349111) |
| 21-Oct-2026 09:57 | WB Roofing | 469-599-3467 | 469-208-7444 | Inbound call | Missed | 00:00:00 | [43346176](https://callsling.com/call-detail-43346176) |

The list’s **Seconds** cells were blank for both. The caller discrepancy for **43349111** is an observed difference between the list and detail page.

Both detail pages were opened. Their fields showed:

| Field | 43346176 | 43349111 |
|---|---|---|
| Page heading | Call From 469-599-3467 | Call From 469-238-1206 |
| Caller Number | 469-599-3467 | 469-238-1206 |
| Location | TX | FRISCO, TX |
| Source Type | Google Organic | Google Organic |
| Tracking Number | 469-208-7444 | 972-846-9992 |
| Time | 21-Oct-2026 09:57 | 22-Oct-2026 07:32 |
| Relative-time text | `(1 days ago)` | `(-0 days ago)` |
| Duration | 00:00:00 | 00:00:00 |
| Status | Missed | no-answer |
| Direction heading | Inbound call | Inbound call |
| Company Name | WB Roofing | RoyalBully Agency |
| Total interactions | 1 | 35 |
| Activity On | 21-Oct-2026 09:57 | 22-Oct-2026 07:32 |
| Lead Qualification | “No lead qualification was identified for this call.” | Same |
| Tag | All | All |
| Lead Location on Map | `, TX` | `FRISCO, TX` |
| Call Recording | “No recording available for this call.” | Same |
| Call Transcription | Heading present; no transcription content shown | Same |
| Review: Tag | All | All |
| Review: Value ($) | Blank | Blank |
| Review: Note | Blank | Blank |
| Caller-history heading | All Calls From 469-599-3467 (1 total) | All Calls From 469-238-1206 (15 total) |

**No per-call status-transition history was displayed.** The lower tables contain other calls from the caller, each with its own status.

For **43346176**, that table had one row: WB Roofing; Google Organic; 21-Oct-2026 09:57; from 469-599-3467 to 469-208-7444; location `, TX`; status Missed; duration blank.

For **43349111**, I read both [page 1](https://callsling.com/call-detail-43349111) and [page 2](https://callsling.com/call-detail-43349111-page-2). There were **35 rows**, despite the heading saying **“15 total.”** Every row showed **RoyalBully Agency**, **Google Organic**, **from 469-238-1206**, **to 972-846-9992**:

| Call ID | Date/time as shown | City, State | Status | Duration |
|---|---|---|---|---|
| 43349111 | 22-Oct-2026 07:32 | FRISCO, TX | no-answer | Blank |
| 43335963 | 17-Oct-2026 12:58 | FRISCO, TX | busy | Blank |
| 43335944 | 17-Oct-2026 12:40 | FRISCO, TX | busy | Blank |
| 43225760 | 10-Sep-2026 10:53 | `,` | completed | 12s |
| 43222779 | 09-Sep-2026 13:10 | `,` | completed | 13s |
| 43222776 | 09-Sep-2026 13:09 | FRISCO, TX | no-answer | Blank |
| 43222422 | 09-Sep-2026 12:16 | FRISCO, TX | completed | 35s |
| 43219184 | 08-Sep-2026 14:18 | FRISCO, TX | completed | 8s |
| 43219031 | 08-Sep-2026 13:56 | FRISCO, TX | completed | 13s |
| 43219008 | 08-Sep-2026 13:54 | `,` | completed | 16s |
| 43218951 | 08-Sep-2026 13:44 | `,` | completed | 6s |
| 43218771 | 08-Sep-2026 13:08 | `,` | completed | 37s |
| 43218759 | 08-Sep-2026 13:06 | `,` | completed | 22s |
| 43218758 | 08-Sep-2026 13:06 | `,` | no-answer | Blank |
| 43218754 | 08-Sep-2026 13:05 | `,` | failed | Blank |
| 43218736 | 08-Sep-2026 13:02 | `,` | no-answer | Blank |
| 43218697 | 08-Sep-2026 12:56 | `,` | completed | 12s |
| 43216223 | 07-Sep-2026 15:53 | `,` | completed | 19s |
| 43216202 | 07-Sep-2026 15:35 | `,` | completed | 24s |
| 43215526 | 07-Sep-2026 09:49 | `,` | completed | 20s |
| 43215483 | 07-Sep-2026 09:28 | FRISCO, TX | completed | 26s |
| 43214270 | 06-Sep-2026 12:48 | `,` | completed | 74s |
| 43214249 | 06-Sep-2026 12:32 | `,` | completed | 36s |
| 43214248 | 06-Sep-2026 12:30 | FRISCO, TX | completed | 46s |
| 43214240 | 06-Sep-2026 12:19 | FRISCO, TX | completed | 96s |
| 43208418 | 03-Sep-2026 19:05 | FRISCO, TX | completed | 25s |
| 43207279 | 03-Sep-2026 14:28 | FRISCO, TX | completed | 19s |
| 43207264 | 03-Sep-2026 14:27 | FRISCO, TX | completed | 18s |
| 43207057 | 03-Sep-2026 13:52 | FRISCO, TX | completed | 22s |
| 43207041 | 03-Sep-2026 13:49 | FRISCO, TX | completed | 32s |
| 43206924 | 03-Sep-2026 13:26 | `,` | completed | 61s |
| 43206918 | 03-Sep-2026 13:25 | `,` | completed | 33s |
| 43205359 | 03-Sep-2026 09:06 | `,` | completed | 14s |
| 43205289 | 03-Sep-2026 08:41 | `,` | completed | 36s |
| 42975975 | 23-Jun-2026 15:18 | `,` | failed | Blank |

Other notable webhook statements appeared in the [payload reference](https://callsling.com/webhook/payload-documentation.html), marked **“Reviewed 22 October 2026”** and **“All sample data is synthetic.”** These are documentation claims, not observed deliveries:

- Delivery uses HTTP POST, `application/json`, and `X-Signature`, with hexadecimal HMAC-SHA256 over the exact body. The secret is used as plain text, without base64 decoding.
- It states a **1-second overall timeout**, **2-second connect timeout**, up to **five redirects**, and **“There is no retry loop in this service.”**
- It says logs store payload, notification type, response status, reason phrase, headers, and body; failures add `code` and `getMessage`.
- Incoming and outgoing texts both use **`event: user.text`**. The notification type controls filtering but is absent from the JSON.
- Incoming-text webhooks omit `text_id` and media/MMS URLs. Automated outgoing replies can have lowercase **`incoming`** as their direction.
- The envelope timestamp is creation time, not the original event date; text/call date strings have no timezone offset.
- Email has no direction field; subject/body filtering retains only ASCII letters, digits, periods, spaces, and hyphens.

The documentation mentions enabling the webhook, but the settings page exposes no separate Enabled control. The test page said **“No test has been sent”**; I did not send one.

**Facts versus inference:** the matching SMS record proves that CallSling’s portal recorded the text. Identifying it as your test is supported by the exact body and numbers. Its presence does **not** establish that a webhook was attempted or accepted. Incoming direction is inferred for the text because no explicit direction field appeared.

**Coverage and limits:** Calls used All Campaigns and Last 30 days. The first 20 rows ran newest-first from October 22 through October 14; pages 2–5 were not opened. Both requested call details and both pages of 43349111’s caller history were examined. No settings, records, or saved views were changed; no test events, messages, downloads, or receiver checks were performed.

The remaining uncertainty is the actual webhook attempt and response for **SMS 4732298**. I recommend requesting CallSling’s internal delivery log for that ID and **2026-10-22 11:54:17 UTC**, including notification type, target URL, response status/body, and error fields, through Zendesk **14046**. No reply has been sent.