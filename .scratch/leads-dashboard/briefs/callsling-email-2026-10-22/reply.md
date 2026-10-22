Status: **complete**.

A new Brandon update arrived for Zendesk request **14046**, in two copies: **Inbox UIDs 29527 and 29528**. He says the API key worked in his tests and promises to test the webhook. **He does not confirm a resend or answer any of the five questions.**

Evidence: Roundcube at `server.royalbully.net:2096`, examined 2026-10-21 around 16:35–16:39 UTC. Both messages’ new bodies and links matched exactly; their email Message-IDs differ.

**New message metadata**

| Field | UID 29527 | UID 29528 |
|---|---|---|
| Date header | 2026-10-21 10:13:14 UTC | 2026-10-21 10:13:14 UTC |
| Local equivalent | 2026-10-21 06:13:14 EDT | 2026-10-21 06:13:14 EDT |
| Delivered | 06:13:59 −0400 | 06:13:58 −0400 |
| From | `"Tech (Sling)" <support@sling.zendesk.com>` | Same |
| To | `Michael Kypuros <general@royalbully.net>` | Same |
| Cc | No Cc header | No Cc header |
| Subject | `[Sling] Re: API access blocked: "Your server IP is not authorized"` | Same |
| Read status before opening | Read | Read |

Reply-To in both: `Sling <support+idMEXEPE-E66K2@sling.zendesk.com>`.

**New body verbatim, shared by both copies**

Quoted history is omitted. Blank-line spacing is simplified.

```text
##- Please type your reply above this line -##

Your request (14046) has been updated. To add additional comments, reply to this email.

Tech (Sling)

Oct 21, 2026, 06:13 EDT

Hello Michael,

I hope you are doing well.

I have reviewed your query and tested your API key using a cURL request from the console, as well as through the API documentation. I can confirm that it is working correctly. Please see the screenshot below for reference.

Code:

curl -X 'POST' \
  'https://callsling.com/api/all-calls' \
  -H 'accept: application/json' \
  -H 'AuthorizationToken: Token api_key=User your key' \
  -H 'Content-Type: application/json' \
  -d '{
  "page": 1,
  "per_page": 10,
  "tracking_number_id": 20172535,
  "call_status": "",
  "date_range": "last_30_days",
  "start_date": "",
  "end_date": ""
}'

If you still face any issues, please share your code sample, and I'll check it.

Thank you for confirming. I'll test the webhook and update you once the testing is complete.

Thanks,
Brandon

Attachment(s)
Selection_2679.png
```

Standard footer after the quoted history:

```text
This email is a service from Sling. Delivered by Zendesk
[MEXEPE-E66K2]
```

**Answers against our five questions**

| Our question | What the new reply answers |
|---|---|
| 1. Are busy calls sent, and under which event name? | Unanswered. |
| 2. Are inbound texts sent, under which event name, with a sample payload? | Unanswered; no sample supplied. |
| 3. Does either require another setting? | Unanswered. |
| 4. Was the 18 Oct 09:49 UTC request their test? | Unanswered. |
| 5. Which is correct for call 43338422: Missed/0 s or completed/25 s? | Unanswered. |

For webhook testing/resending, his exact commitment is: “I'll test the webhook and update you once the testing is complete.” **No completed resend, time, event list, or delivery result is reported.**

For API access, **Brandon reports** successful tests from a console and the API documentation. He does not identify the source IP or report another change on their side. I did not independently test API access or webhook delivery.

**Newest 30 Inbox rows**

Dates and times below use Roundcube’s displayed **EDT (UTC−04:00)**. Read status was captured before I opened the Sling messages.

| Date/time | From | Subject | UID | State |
|---|---|---|---:|---|
| 2026-10-21 12:17 | cPanel on homebaseroofing.com | [homebaseroofing.com] ⚠ homebaseroofing.com: Potential reduced AutoSSL coverage | 29533 | Unread |
| 2026-10-21 11:28 | RoyalBully | Call Received | 29532 | Unread |
| 2026-10-21 11:15 | Liam Devine | Since you left Blaze | 29531 | Unread |
| 2026-10-21 09:25 | GeoImgr | Recurring charge for GeoImgr Pro Subscription. | 29530 | Unread |
| 2026-10-21 08:20 | evie Toylor | Re: White-label AEO & GEO for your agency!! | 29529 | Unread |
| 2026-10-21 06:13 | Tech (Sling) | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29528 | Read |
| 2026-10-21 06:13 | Tech (Sling) | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29527 | Read |
| 2026-10-21 04:02 | WordPress | [Wordfence Alert] Problems found on superstarentertainmentdfw.com | 29526 | Unread |
| 2026-10-21 04:01 | WordPress | [Wordfence Alert] Problems found on mobilemonkeysgarage.com | 29525 | Unread |
| 2026-10-21 03:42 | WordPress | [Wordfence Alert] Problems found on www.royalbully.net | 29524 | Unread |
| 2026-10-21 03:25 | WordPress | [Wordfence Alert] Problems found on www.sanantoniodrainexperts.com | 29523 | Unread |
| 2026-10-21 03:08 | WordPress | [Wordfence Alert] Problems found on sanantonio-waterheater.com | 29522 | Read |
| 2026-10-21 02:32 | cPanel on 162-246-18-98.cprapid.com | [162-246-18-98.cprapid.com] ⛔ Backup transport errors. | 29521 | Read |
| 2026-10-21 01:22 | WordPress | [Wordfence Alert] Problems found on texasbackyardenclosures.com | 29520 | Read |
| 2026-10-20 22:20 | Jotform | Announcing Jotform App Builder for ChatGPT and Claude | 29519 | Read |
| 2026-10-20 21:02 | WordPress | [Wordfence Alert] Problems found on saplumbing.net | 29518 | Read |
| 2026-10-20 20:50 | cPanel on royalbully.net | [royalbully.net] callsling-relay.royalbully.net: AutoSSL certificate installed! | 29517 | Read |
| 2026-10-20 19:29 | WordPress | [Wordfence Alert] Problems found on kristensweeden.com | 29516 | Read |
| 2026-10-20 19:25 | WordPress | [Wordfence Alert] www.sanantoniodrainexperts.com User locked out from signing in | 29515 | Read |
| 2026-10-20 17:03 | North Dallas Construction | Request an appointment | 29514 | Read |
| 2026-10-20 13:47 | WordPress | [Wordfence Alert] Problems found on texasbackyardenclosures.com | 29513 | Unread |
| 2026-10-20 13:33 | Darlene Dixon | Quick Question | 29512 | Unread |
| 2026-10-20 12:27 | Vanessa Mulkey | Re: report | 29511 | Unread |
| 2026-10-20 12:16 | RoyalBully | Call Received | 29510 | Unread |
| 2026-10-20 11:19 | Jotform | Re: Theplumbinghouse contact form - Andres Felipe | 29509 | Unread |
| 2026-10-20 09:17 | cPanel on homebaseroofing.com | [homebaseroofing.com] ⚠ homebaseroofing.com: Potential reduced AutoSSL coverage | 29508 | Unread |
| 2026-10-20 09:14 | Yoast | Google, Bing & AI shopping: What's changing in SEO? | 29507 | Unread |
| 2026-10-20 04:27 | WordPress | [Wordfence Alert] Problems found on elheetconsulting.com | 29506 | Unread |
| 2026-10-20 03:57 | WordPress | [Wordfence Alert] Problems found on mobilemonkeysgarage.com | 29505 | Unread |
| 2026-10-20 03:46 | WordPress | [Wordfence Alert] Problems found on www.royalbully.net | 29504 | Unread |

**`sling` search results after the cutoff**

The search used **Subject + Sender**, **All folders**, all message types, and no date restriction. It returned **261 results across six pages**, all examined.

These are the results after 2026-10-20 10:32 UTC:

| Date/time UTC | Folder | From | Subject | UID | State |
|---|---|---|---|---:|---|
| 2026-10-21 10:13:14 | Inbox | Tech (Sling) | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29528 | Read |
| 2026-10-21 10:13:14 | Inbox | Tech (Sling) | [Sling] Re: API access blocked: "Your server IP is not authorized" | 29527 | Read |
| 2026-10-21 00:50 | Inbox | cPanel on royalbully.net | [royalbully.net] callsling-relay.royalbully.net: AutoSSL certificate installed! | 29517 | Read |
| 2026-10-20 10:32:54 | Sent | general@royalbully.net | Re: [Sling] Re: API access blocked: "Your server IP is not authorized" | 16 | Read |

Sent UID 16 is our baseline reply, included because its seconds put it after the literal 10:32:00 cutoff. Its exact seconds come from your brief; the search displayed Tue 06:32. It was not opened.

**URLs in the two new emails**

Both copies contain the same URLs. None was followed.

```text
https://callsling.com/api/all-calls
https://sling.zendesk.com/attachments/token/umEhzEmPTM7uvH7HBJLZtqs3y/?name=Selection_2679.png&et=1792577594
https://www.zendesk.com/support/?utm_campaign=text&utm_content=Sling&utm_medium=poweredbyzendesk&utm_source=email-notification
```

Links also present in their quoted history:

```text
https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-webhook
mailto:general@royalbully.net
```

**Checks, limits, and next step**

- Captured the newest 30 of **29,533 Inbox messages**.
- Examined all **261 `sling` search rows**. An additional all-folder Subject + Sender search for `zendesk` returned **26 rows**, with no additional newer message.
- Opened only Sling UIDs **29527 and 29528**; compared their new text and links and read both raw headers. UID 29501’s older reply is not repeated here.
- Left non-Sling messages unopened. No attachment was opened or downloaded; remote resources stayed blocked. No API or webhook tests were run.
- Closed and verified closure of **all three tabs** opened for this task.

The observed fact is that Brandon **reports** API success and promises webhook testing. Successful access from our server and any completed resend remain unverified; no hypothesis is needed to fill those gaps. Recommended next step: request his completed webhook test/resend results, including times and events, together with the five outstanding answers. No follow-up was sent.