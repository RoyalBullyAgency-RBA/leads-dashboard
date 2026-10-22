Status: complete.

Sent contains exactly **one message dated 2026-10-20**. I examined all 16 messages in the folder.

| UID | Time | To | Subject |
|---|---|---|---|
| [16](https://173-214-169-34.cprapid.com:2096/cpsess1256946968/3rdparty/roundcube/?_task=mail&_mbox=INBOX.Sent&_uid=16&_action=show) | 06:32:54 −0400 / 10:32:54 UTC | support+idMEXEPE-E66K2@sling.zendesk.com | Re: [Sling] Re: API access blocked: "Your server IP is not authorized" |

Body copied from UID 16’s full view, stopping immediately before `On 2026-10-20 03:36, Tech (Sling) wrote:`:

```text
Hello Brandon,

Thank you for enabling API access for 173.214.169.34. We tested it this morning from that server: /api/all-calls no longer answers "Your server IP is not authorized" and now asks for a valid token, as expected. We will confirm with our key next.

Yes, please resend the webhook data. Here is what we see on both sides, to help narrow it down.

Our webhook URL, as set in Webhook Settings with every box ticked (ALL Events, Incoming Call, Outbound Call, Incoming Text, Outbound Text, Incoming Email, Outgoing Email):
https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-webhook

It accepts POST with a JSON body, checks the X-Signature header (HMAC-SHA256 of the raw body, hex, with the signature key from API Integration), and answers 200 "Webhook received successfully.", or 401 if the signature is missing or wrong. We store every accepted delivery and the time of the latest refused request.

Delivered, all as event "user.call": calls 43335931, 43336926, 43338422, 43339138, 43339250, 43340541 and 43340954. That is every call in Call Reports from 17 to 19 Oct except the two below.

Never delivered:
- Calls 43335944 and 43335963 (inbound, busy, 0 seconds, 17 Oct).
- All four texts in Text Leads for 17 and 18 Oct: 4727485, 4727505 and 4727684 (RoyalBully Agency) and 4727866 (Art HVAC). We have never received a text event.

The only refused request we have recorded was on 18 Oct at 09:49 UTC, with no X-Signature header, and there has been none since. So text 4727866 (18 Oct) did not reach our URL at all, signed or unsigned.

Could you tell us:
1. Are busy calls sent by webhook? Under which event name?
2. Are inbound texts sent by webhook? Under which event name, and could you share a sample payload?
3. Does either need a setting beyond Webhook Settings, for the account, a company or a tracking number?
4. Was the request on 18 Oct at 09:49 UTC a test from your side?
5. Call 43338422 shows as Missed, 0 seconds, in Call Reports, but its webhook had call_status "completed" and call_duration 25. Which should we rely on?

If you can send a test busy call and a test text event to the URL above, we will confirm here what arrived and when.

Best regards,
Michael

```

Headers verified in UID 16’s full headers:

- From: `general@royalbully.net`
- To: `Sling <support+idMEXEPE-E66K2@sling.zendesk.com>`
- Cc: absent
- Bcc: absent
- Date: `Tue, 20 Oct 2026 06:32:54 -0400`
- Subject: `Re: [Sling] Re: API access blocked: "Your server IP is not authorized"`

In the [Inbox](https://173-214-169-34.cprapid.com:2096/cpsess1256946968/3rdparty/roundcube/?_task=mail&_mbox=INBOX), **no Sling or Zendesk messages dated after 2026-10-20 10:32 UTC were found**. The newest Sling entries were UIDs **29501 and 29500**, both displayed as **Today 03:36**, from `support@sling.zendesk.com`, subject `[Sling] Re: API access blocked: "Your server IP is not authorized"`.

Coverage: examined Inbox rows 1–50 of 29,506, displayed newest first; the newest message was UID 29506 at Today 04:27. No Inbox messages were opened. This check uses the list’s Date values; receipt headers were not examined. Observations completed by **10:35:58 UTC**; no hypotheses used.

No tabs were opened during this run. Recommended next step: recheck the Inbox later for a response.