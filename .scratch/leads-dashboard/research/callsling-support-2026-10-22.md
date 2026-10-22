# CallSling support reply, read 2026-10-22

Read by Sol (Codex, `--job browse`, session 01a1636a-b017-7660-a430-25cd9023dddd) from
general@royalbully.net (Roundcube on `server.royalbully.net:2096`, Stefan's open tab),
11:41–11:47 UTC, at Stefan's request. Zendesk request **14046**. Follows
`callsling-support-2026-10-21.md`. Sol's full reply, with Inbox rows, searches and the two "Call
Received" emails: `.scratch/leads-dashboard/briefs/callsling-email-2026-10-22-pm/reply.md`.

## New messages

| Date | From | UIDs |
|---|---|---|
| 2026-10-22 11:32:40 UTC (07:32 EDT) | Tech (Sling), Brandon | 29544, 29545 (identical new text) |

Subject `[Sling] Re: API access blocked: "Your server IP is not authorized"`. To `Michael Kypuros
<general@royalbully.net>`, no Cc; Reply-To `Sling <support+idMEXEPE-E66K2@sling.zendesk.com>`. No new
attachment. Nothing else from Sling or Zendesk after 2026-10-21 10:13 UTC (all-folder `sling`: 30
results, `zendesk`: 14, younger than a week). Sent still ends at UID 16 (2026-10-20 10:32:54 UTC).

## Brandon, verbatim (blank lines normalised by Sol)

> Hello Michael,
>
> I hope you are doing well.
>
> I hope you were able to resolve the API access and token issues. If you are still facing any issues, please share a code sample, and I'll be happy to help resolve them.
>
> Regarding the webhook. Please review the details below.
>
> - All four texts in Text Leads for 17 and 18 Oct: 4727485, 4727505 and 4727684 (RoyalBully Agency) and 4727866 (Art HVAC). We have never received a text event.
> \>> There was a technical issue caused by a conflict between app push notifications and webhook data delivery. This prevented you from receiving incoming message webhook notifications. We have now fixed the issue.
>
> Could you please test it again and confirm whether you are receiving the incoming message webhooks correctly?
>
> We have also updated our documentation and created a new page explaining the payloads sent by our system. You can check it here:
>
> https://callsling.com/webhook/payload-documentation.html
>
> I have reviewed your questions. Please see my responses below.
>
> 1. Are busy calls sent by webhook? Under which event name?
>
> A: Yes. Incoming busy calls are sent under the event name user.calls, with calls.call_status set to "busy", provided Incoming Calls is enabled in Webhook Settings.
>
> 2. Are inbound texts sent by webhook? Under which event name, and could you share a sample payload?
> Yes. Inbound texts are sent under the event name user.text, provided Incoming Texts is enabled in Webhook Settings. Here is a sample payload:
>
> ```json
> {
>   "event": "user.text",
>   "timestamp": 1792665000,
>   "text": {
>     "sms_id": 51001,
>     "sender_city": "Washington",
>     "sender_country": "US",
>     "sender_phone_number": "+12025550101",
>     "sender_state": "DC",
>     "text_body": "This is a sample inbound text.",
>     "text_date": "2026-10-22 10:30:00",
>     "tracking_phone_number": "+12025550102",
>     "tracking_number_id": 20153159,
>     "direction": "Incoming"
>   }
> }
> ```
>
> 3. Does either need a setting beyond Webhook Settings, for the account, a company or a tracking number?
> A: The webhook sender requires an active account, enabled Webhook Settings, a webhook URL, a signature key, and the relevant event enabled. No additional company-level or tracking-number-level webhook setting is checked.
>
> 4. Was the request on 18 October at 09:49 UTC a test from your side?
> A: No, that was not a test from our side.
>
> 5. Call 43338422 shows as Missed, 0 seconds, in Call Reports, but its webhook had call_status: "completed" and call_duration: 25. Which should we rely on?
> We're investigating this discrepancy. We identified two call-end signals that appear to have caused conflicting status updates. A fix is in progress and is planned for release by the end of next week. Until we verify this call's underlying records, we cannot confirm which status and duration are correct.
>
> 6. If you can send a test busy call and a test text event to the URL above, we will confirm here what arrived and when.
> A: We haven't sent these test events yet. You can use the signed curl examples in our webhook documentation to send sample busy-call and inbound-text payloads to your test endpoint. Replace the sample URL and secret with your endpoint URL and signature key, and set calls.call_status to "busy" for the busy-call test.
>
> Note: We are updating our call webhook events to fix issues with call status and duration accuracy. We expect to release these updates by the end of next week.
>
> In the meantime, if you would like us to resend the recent call data to your webhook, please share the date range. I'll send the data manually for you.
>
> If you have any further questions, please let me know.
>
> Thank you for your cooperation and patience.
>
> Thanks,
> Brandon

Links (not followed): `https://callsling.com/webhook/payload-documentation.html`; Zendesk footer.

## Our side, read 2026-10-22 about 11:50 UTC (Lovable `query_database`)

- `callsling_deliveries` after 2026-10-21 10:00 UTC: one, `user.call`, call 43346176 (Flying Cow),
  `call_status` completed, received 2026-10-21 14:57:32 UTC. No `user.text`, no `user.calls`.
- The sync's API row for the same call 43346176 says `Missed`, duration 0: the 43338422 mismatch
  again.
- Call 43349111 (RoyalBully Agency, +19728469992, from +14692381206), `no-answer`, 0 s, at
  2026-10-22 07:32:31 (CallSling's time; its "Call Received" email, UID 29546, arrived 11:33:02
  UTC): read by the sync at 11:45:03 UTC, **no webhook delivery**.
- `callsling_connection`: API check 200 at 2026-10-21 17:10:07 UTC ("Calls fetched successfully").
  Last refusal still 2026-10-18 09:49:41 UTC, "No X-Signature header" (not Sling, per Brandon).
- `callsling_sync`: last run ended 2026-10-22 11:45:33 UTC, done.

## Not checked

- The payload documentation page (not opened).
- Whether incoming texts now arrive: no text has been sent to a tracking number since the fix.
- Whether `user.calls`/`calls` (Brandon's busy-call name) is a real second shape or a typo for
  the `user.call`/`call` our deliveries carry.

## Our reply, sent 2026-10-22 08:30:46 −0400 (12:30:46 UTC)

Sent by Sol (`--act`, session 01a16391-c46f-75f2-adfe-bcc2d2708c17, second try; the first
stopped on the Sent folder's name, `INBOX.Sent`) from general@royalbully.net, as a reply to
Inbox UID 29545, to `Sling <support+idMEXEPE-E66K2@sling.zendesk.com>`, no Cc/Bcc, no
attachments, signed Michael, with Stefan's approval. **Sent UID 17**, the only message sent that
day. Body: `../briefs/callsling-email-2026-10-22-pm/draft-reply.md`; Sol's copy of the sent body
matched it line for line (19 lines, compared by Claude). The facts behind it:
`callsling-webhook-truth-2026-10-22.md`.

It confirmed the API and texts work (test SMS 4732298), listed the missing busy and no-answer
calls (43335944, 43335963, 43349111) and the Missed-as-completed ones (43338422, 43346176), and
asked: `user.call` vs `user.calls`; their delivery log for the three missing calls; the longer
webhook durations; one update per call vs several; whether the 1-second timeout stops anything.
Resend: yes, after their call fix ships, 17 Oct to the release date.
