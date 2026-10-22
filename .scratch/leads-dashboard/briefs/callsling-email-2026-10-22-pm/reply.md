Status: **complete**.

There is a new Brandon reply on Zendesk request **14046**, dated **22 October 2026, 11:32:40 UTC (07:32 EDT)**, duplicated as Inbox **UIDs 29544 and 29545**. The new text is identical.

Sling says it fixed the issue preventing incoming-text webhooks. **The requested busy-call and text test events have not been sent.** They ask us to retest incoming texts and confirm receipt, and to supply a date range if we want recent call data resent manually. Call-status/duration fixes remain in progress.

Everything below comes from Stefan’s existing Roundcube tab, examined on **22 October 2026, approximately 11:41–11:47 UTC**.

The support message headers are:

| Field | Both copies |
|---|---|
| From | `"Tech (Sling)" <support@sling.zendesk.com>` |
| To | `Michael Kypuros <general@royalbully.net>` |
| Cc | No Cc header |
| Reply-To | `Sling <support+idMEXEPE-E66K2@sling.zendesk.com>` |
| Subject | `[Sling] Re: API access blocked: "Your server IP is not authorized"` |
| Date | `Thu, 22 Oct 2026 11:32:40 +0000` |
| UIDs | **29544, 29545** |
| Attachments | No new attachments. Quoted history contains a link named `Selection_2679.png`; unopened. |

Their full new text follows, with quoted history omitted and blank-line spacing normalized:

```text
##- Please type your reply above this line -##

Your request (14046) has been updated. To add additional comments, reply to this email.

Tech (Sling)

Oct 22, 2026, 07:32 EDT

Hello Michael,

I hope you are doing well.

I hope you were able to resolve the API access and token issues. If you are still facing any issues, please share a code sample, and I'll be happy to help resolve them.

Regarding the webhook. Please review the details below.

- All four texts in Text Leads for 17 and 18 Oct: 4727485, 4727505 and 4727684 (RoyalBully Agency) and 4727866 (Art HVAC). We have never received a text event.
>> There was a technical issue caused by a conflict between app push notifications and webhook data delivery. This prevented you from receiving incoming message webhook notifications. We have now fixed the issue.

Could you please test it again and confirm whether you are receiving the incoming message webhooks correctly?

We have also updated our documentation and created a new page explaining the payloads sent by our system. You can check it here:

https://callsling.com/webhook/payload-documentation.html

I have reviewed your questions. Please see my responses below.

1. Are busy calls sent by webhook? Under which event name?

A: Yes. Incoming busy calls are sent under the event name user.calls, with calls.call_status set to "busy", provided Incoming Calls is enabled in Webhook Settings.

2. Are inbound texts sent by webhook? Under which event name, and could you share a sample payload?
Yes. Inbound texts are sent under the event name user.text, provided Incoming Texts is enabled in Webhook Settings. Here is a sample payload:

{
  "event": "user.text",
  "timestamp": 1792665000,
  "text": {
    "sms_id": 51001,
    "sender_city": "Washington",
    "sender_country": "US",
    "sender_phone_number": "+12025550101",
    "sender_state": "DC",
    "text_body": "This is a sample inbound text.",
    "text_date": "2026-10-22 10:30:00",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 20153159,
    "direction": "Incoming"
  }
}

3. Does either need a setting beyond Webhook Settings, for the account, a company or a tracking number?
A: The webhook sender requires an active account, enabled Webhook Settings, a webhook URL, a signature key, and the relevant event enabled. No additional company-level or tracking-number-level webhook setting is checked.

4. Was the request on 18 October at 09:49 UTC a test from your side?
A: No, that was not a test from our side.

5. Call 43338422 shows as Missed, 0 seconds, in Call Reports, but its webhook had call_status: "completed" and call_duration: 25. Which should we rely on?
We're investigating this discrepancy. We identified two call-end signals that appear to have caused conflicting status updates. A fix is in progress and is planned for release by the end of next week. Until we verify this call's underlying records, we cannot confirm which status and duration are correct.

6. If you can send a test busy call and a test text event to the URL above, we will confirm here what arrived and when.
A: We haven't sent these test events yet. You can use the signed curl examples in our webhook documentation to send sample busy-call and inbound-text payloads to your test endpoint. Replace the sample URL and secret with your endpoint URL and signature key, and set calls.call_status to "busy" for the busy-call test.

Note: We are updating our call webhook events to fix issues with call status and duration accuracy. We expect to release these updates by the end of next week.

In the meantime, if you would like us to resend the recent call data to your webhook, please share the date range. I'll send the data manually for you.

If you have any further questions, please let me know.

Thank you for your cooperation and patience.

Thanks,
Brandon
```

The standard footer, after the omitted history, reads:

```text
This email is a service from Sling. Delivered by Zendesk
[MEXEPE-E66K2]
```

The reply maps to our questions as follows. Evidence for every answer is **Inbox UIDs 29544/29545**, quoted above.

| Question or issue | What the update establishes |
|---|---|
| 1. Busy calls | Yes, according to support: **`user.calls`**, with `calls.call_status: "busy"` and Incoming Calls enabled. This is plural `user.calls`; earlier deliveries in our quoted report used singular `user.call`. That difference remains unverified. |
| 2. Incoming texts | **`user.text`**, with Incoming Texts enabled; sample supplied. Sling reports the push-notification/webhook conflict fixed. No deployment time or successful delivery result supplied. |
| 3. Other settings | Active account, enabled Webhook Settings, URL, signature key and relevant event enabled. No additional company or tracking-number setting checked. |
| 4. 18 October 09:49 UTC request | They explicitly say it **was not their test**. Its origin remains unidentified. |
| 5. Call 43338422 | Still unresolved. Two call-end signals apparently caused conflicting updates; neither status/duration is confirmed correct. Fix planned “by the end of next week.” |
| Requested test deliveries | Explicitly **not sent yet**. They suggest we send signed sample payloads ourselves. |
| Resend | No completed resend or delivery result reported. They offer a manual resend after we provide a date range. |
| Changes on Sling’s side | Incoming-message delivery conflict reportedly fixed; payload documentation reportedly updated; call-status/duration updates still pending. |

The update gives **no new IP allowlist or endpoint-unblocking confirmation**. The previously approved API source IP is **173.214.169.34**, corroborated by the history inside these messages. Your supplied context says Lovable Cloud remains unallowlisted and API requests use the server relay; I did not retest that. The new explanation concerns **incoming-text webhook delivery inside Sling**, not an IP firewall block. Nothing establishes that API allowlisting changed for `/api/authenticate`, `/api/all-calls`, or other endpoints.

Their actionable requests, quoted exactly, are:

- **Conditional API troubleshooting:** “If you are still facing any issues, please share a code sample, and I'll be happy to help resolve them.”
- **Retest and confirm:** “Could you please test it again and confirm whether you are receiving the incoming message webhooks correctly?”
- **Review:** “Regarding the webhook. Please review the details below.” They also point us to the new payload documentation.
- **Suggested sample tests:** “You can use the signed curl examples in our webhook documentation to send sample busy-call and inbound-text payloads to your test endpoint. Replace the sample URL and secret with your endpoint URL and signature key, and set calls.call_status to "busy" for the busy-call test.”
- **Conditional resend:** “In the meantime, if you would like us to resend the recent call data to your webhook, please share the date range. I'll send the data manually for you.”
- **General invitation:** “If you have any further questions, please let me know.”

**No deadline is imposed on us.** Their own release expectation is “by the end of next week”; no precise calendar date is given. The Zendesk wrapper additionally says, “To add additional comments, reply to this email.”

These are all **18 Inbox rows newer than UID 29528**. Dates below are Roundcube’s displayed times, consistent with EDT (UTC−4). Read states are **at first inspection**.

| Date/time | From | Subject | UID | Initial state |
|---|---|---|---:|---|
| Oct 22 07:33 | RoyalBully | Call Received | 29546 | Unread |
| Oct 22 07:32 | Tech (Sling) | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29545 | Read |
| Oct 22 07:32 | Tech (Sling) | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29544 | Read |
| Oct 22 04:48 | WordPress | [Wordfence Alert] Problems found on www.royalbully.net | 29543 | Unread |
| Oct 22 04:27 | WordPress | [Wordfence Alert] Problems found on elheetconsulting.com | 29542 | Unread |
| Oct 22 02:37 | cPanel on 162-246-18-98.cprapid.com | [162-246-18-98.cprapid.com] ⛔ Backup transport errors. | 29541 | Unread |
| Oct 21 21:03 | WordPress | [Wordfence Alert] Problems found on saplumbing.net | 29540 | Unread |
| Oct 21 20:31 | North Dallas Construction | Request an appointment | 29539 | Unread |
| Oct 21 18:24 | WordPress | [Wordfence Alert] Problems found on kristensweeden.com | 29538 | Unread |
| Oct 21 17:31 | WordPress | [Wordfence Alert] Problems found on sanantonio-waterheater.com | 29537 | Unread |
| Oct 21 16:47 | WordPress | [Wordfence Alert] Problems found on superstarentertainmentdfw.com | 29536 | Unread |
| Oct 21 16:16 | WordPress | [Wordfence Alert] Problems found on www.royalbully.net | 29535 | Unread |
| Oct 21 16:01 | WordPress | [Wordfence Alert] Problems found on mobilemonkeysgarage.com | 29534 | Unread |
| Oct 21 12:17 | cPanel on homebaseroofing.com | [homebaseroofing.com] ⚠ homebaseroofing.com: Potential reduced AutoSSL coverage | 29533 | Unread |
| Oct 21 11:28 | RoyalBully | Call Received | 29532 | Unread |
| Oct 21 11:15 | Liam Devine | Since you left Blaze | 29531 | Unread |
| Oct 21 09:25 | GeoImgr | Recurring charge for GeoImgr Pro Subscription. | 29530 | Unread |
| Oct 21 08:20 | evie Toylor | Re: White-label AEO & GEO for your agency!! | 29529 | Unread |

I searched **Entire message → All folders → younger than a week**, covering the requested cutoff of **21 October 10:13 UTC**. `sling` returned **30 results**, all examined; `zendesk` returned **14**, all examined. Their results after the cutoff were:

| Search | UTC message date | From | Subject | Inbox UID | Initial state |
|---|---|---|---|---:|---|
| sling | Oct 22 11:33:02 | RoyalBully `<noreply@mycallmessage.com>` | Call Received | 29546 | Unread |
| sling, zendesk | Oct 22 11:32:40 | Tech (Sling) `<support@sling.zendesk.com>` | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29545 | Read |
| sling, zendesk | Oct 22 11:32:40 | Tech (Sling) `<support@sling.zendesk.com>` | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29544 | Read |
| sling | Oct 21 15:28:03 | RoyalBully `<noreply@mycallmessage.com>` | Call Received | 29532 | Unread |

The two automated notifications are also CallSling messages, so I opened and included them. Both are now read. Neither asks us to send or confirm anything.

| Field | UID 29546 | UID 29532 |
|---|---|---|
| Date, UTC | Oct 22 11:33:02 | Oct 21 15:28:03 |
| From | RoyalBully `<noreply@mycallmessage.com>` | RoyalBully `<noreply@mycallmessage.com>` |
| To | `general@royalbully.net` | RoyalBully `<general@royalbully.net>` |
| Cc / Reply-To | Neither header present | Neither header present |
| Subject | Call Received | Call Received |
| Attachments | None | None |

**UID 29546**, verbatim body, with blank-line spacing normalized:

```text
Hi RoyalBully Agency,

This is a friendly notification that you received the following call:

Call From: +14692381206

Call To: +19728469992

Time: 2026-10-22 07:32:31

Call Status: no-answer

Call Duration: 0 Sec

Call Link: Call is not recorded because of call status is no-answer

You are receiving this email because you are subscribed to email alerts for RoyalBully Agency tracking numbers.

Thanks,

View Full Call Details

CallSling
callsling.com   |   support@callsling.com
Unsubscribe
```

**UID 29532**, verbatim body, with blank-line spacing normalized:

```text
Hi Flying Cow Roofing,

This is a friendly notification that you received the following call:

Call From: +14695993467

Call To: +14692087444

Time: 2026-10-21 09:57:14

Call Status: Missed

Call Duration: 0 Sec

Call Link: Call is not recorded because of call status is Missed

You are receiving this email because you are subscribed to email alerts for Flying Cow Roofing tracking numbers.

Thanks,

View Full Call Details

CallSling
callsling.com   |   support@callsling.com
```

Sent contained **16 messages total**. The only message after **20 October 10:32:00 UTC** is the known baseline:

| UTC date | From → To | Subject | Sent UID | State |
|---|---|---|---:|---|
| Oct 20 10:32:54 | general@royalbully.net → support+idMEXEPE-E66K2@sling.zendesk.com | Re: [Sling] Re: API access blocked: "Your server IP is not authorized" | 16 | Read |

There is **nothing later than Sent UID 16**. Its exact seconds are from your supplied context; the list independently showed Oct 20 06:32 EDT.

The message URLs below were **read as text only, never followed**:

| Location | URL |
|---|---|
| New support text, linked twice | `https://callsling.com/webhook/payload-documentation.html` |
| Support footer | `https://www.zendesk.com/support/?utm_campaign=text&utm_content=Sling&utm_medium=poweredbyzendesk&utm_source=email-notification` |
| Quoted history: webhook endpoint | `https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-webhook` |
| Quoted history: old attachment | `https://sling.zendesk.com/attachments/token/umEhzEmPTM7uvH7HBJLZtqs3y/?name=Selection_2679.png&et=1792668760` |
| Quoted history: email | `mailto:general@royalbully.net` |
| UID 29546: call details | `https://callsling.com/call-details-NDMzNDkxMTF8eDlLcCEy` |
| UID 29546: unsubscribe | `https://callsling.com/unsubscribe?token=Z2VuZXJhbEByb3lhbGJ1bGx5Lm5ldHx4OUtwITI` |
| UID 29532: call details | `https://callsling.com/call-details-NDMzNDYxNzZ8eDlLcCEy` |
| Both notifications | `https://callsling.com` |
| Both notifications | `mailto:support@callsling.com` |

**Observed facts versus unverified claims:** I verified the messages, headers, duplicate new text, search results and Sent listing. Sling’s claimed fix, planned release and stated webhook behavior have **not** been tested here. The call notifications establish email notifications only; they do not establish webhook delivery or who initiated the calls.

Coverage was the Inbox’s first **50 of 29,546 rows**, including every UID above 29528; all **30 sling** and **14 zendesk** recent all-folder results; and all **16 Sent rows**. No relevant body was cut off. No attachments, external message links, API endpoints or webhook tests were opened or run. No reply, resend, setting change, saved search or local research file was created. I opened no browser tabs and left Stefan’s existing tab open on Inbox.

The remaining decisions are the **resend date range** and whether to perform the requested tests. I recommend a controlled incoming-text test and signed busy/text sample tests, then reporting actual receipt times; for the resend, propose **17 October through the test date**, with the timezone explicitly agreed. These are recommendations only—none was performed.