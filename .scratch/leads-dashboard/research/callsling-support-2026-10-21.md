# CallSling support reply, read 2026-10-21

Read by Sol (Codex, `--job browse`, session 01a15f4d-24ce-7400-bf2d-ef075d08eff4) from
general@royalbully.net (Roundcube on `server.royalbully.net:2096`), 16:35–16:39 UTC, at Stefan's
request. Zendesk request **14046**. Follows `callsling-support-2026-10-20.md`. Sol's full reply,
including the newest 30 Inbox rows: `.scratch/leads-dashboard/briefs/callsling-email-2026-10-22/reply.md`.

## New messages

| Date | From | UIDs | Read? |
|---|---|---|---|
| 2026-10-21 06:13:14 EDT (10:13:14 UTC) | Tech (Sling), Brandon | 29527, 29528 | both already marked read before Sol opened them |

Duplicates: identical new body and links, different Message-IDs. Subject `[Sling] Re: API access
blocked: "Your server IP is not authorized"`. To `Michael Kypuros <general@royalbully.net>`, no Cc;
Reply-To `Sling <support+idMEXEPE-E66K2@sling.zendesk.com>`. Attachment `Selection_2679.png`
(not opened). Nothing else from Sling or Zendesk after our 2026-10-20 10:32:54 UTC reply, in
any folder (`sling`: 261 rows, `zendesk`: 26 rows, Subject + Sender).

## Brandon, verbatim (blank lines simplified by Sol)

> Hello Michael,
>
> I hope you are doing well.
>
> I have reviewed your query and tested your API key using a cURL request from the console, as well as through the API documentation. I can confirm that it is working correctly. Please see the screenshot below for reference.
>
> Code:
>
> ```
> curl -X 'POST' \
>   'https://callsling.com/api/all-calls' \
>   -H 'accept: application/json' \
>   -H 'AuthorizationToken: Token api_key=User your key' \
>   -H 'Content-Type: application/json' \
>   -d '{
>   "page": 1,
>   "per_page": 10,
>   "tracking_number_id": 20172535,
>   "call_status": "",
>   "date_range": "last_30_days",
>   "start_date": "",
>   "end_date": ""
> }'
> ```
>
> If you still face any issues, please share your code sample, and I'll check it.
>
> Thank you for confirming. I'll test the webhook and update you once the testing is complete.
>
> Thanks,
> Brandon

Links (not followed): `https://callsling.com/api/all-calls`; the attachment
`https://sling.zendesk.com/attachments/token/umEhzEmPTM7uvH7HBJLZtqs3y/?name=Selection_2679.png&et=1792577594`;
Zendesk's footer link.

## Against our five questions (sent 2026-10-20)

None answered: busy-call webhooks, inbound-text webhooks and a sample payload, extra settings,
the 18 Oct 09:49 UTC request, and 43338422's Missed/0 s vs completed/25 s. No resend reported
yet: he will "test the webhook and update you".

## Not checked

- He tested from his console and their API docs, so his test doesn't show anything about our
  server's IP or Lovable Cloud's. We still haven't tested the real key from 173.214.169.34.
- The screenshot was not opened.

## Our side, read 2026-10-21 about 16:45 UTC (Lovable `query_database`)

- `callsling_deliveries` after 2026-10-20 10:00 UTC: two, both `user.call`, Incoming, completed,
  received 2026-10-20 16:15:22 and 2026-10-21 14:57:32 UTC. Each payload `timestamp` is within
  seconds of its receipt, so they look like live calls, not a resend of the 17–18 Oct events. No
  text event and no other event name.
- `callsling_connection`: the dashboard's API check at 2026-10-21 14:03:17 UTC still got 403 "Your
  server IP is not authorized" (Lovable Cloud's address isn't allowlisted). The latest refusal is
  still 2026-10-18 09:49:41 UTC, "No X-Signature header".
