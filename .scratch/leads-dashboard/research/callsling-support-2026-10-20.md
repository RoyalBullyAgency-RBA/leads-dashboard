# CallSling support reply, read 2026-10-20

Read by Sol (Codex, `--job browse`, session 01a158bb-0d52-74f0-b170-1224f4e90964) from
general@royalbully.net (Roundcube on `173-214-169-34.cprapid.com:2096`), about 09:55 UTC,
at Stefan's request. Zendesk request **14046**. Follows `callsling-support-2026-10-19.md`.
Sol's full reply, including the first 50 of 257 results for `sling`: `.scratch/leads-dashboard/briefs/callsling-email-2026-10-20/reply.md`.

## New messages

| Date (EDT) | From | UIDs | Read? |
|---|---|---|---|
| 2026-10-20 03:36 | Tech (Sling), Brandon | 29500, 29501 | 29501 read from the preview; 29500 not compared |
| 2026-10-20 01:37 | Tech (Sling), Steven | 29495, 29496 | unread; seen only quoted inside 29501 |

Subject: `[Sling] Re: API access blocked: "Your server IP is not authorized"`. To Michael Kypuros
<general@royalbully.net>; Cc not checked.

## 01:37, Steven (as quoted in 29501)

> We have forwarded the concern to our team. we will check and update you accordingly.

## 03:36, Brandon, verbatim (HTML spacing normalised by Sol)

> Hello Michael,
>
> Thanks for the update.
>
> 1. Please enable API access for our static server IP: 173.214.169.34
> A: I have enabled API access for the provided static IP address. You can try again now.
>
> 2. Webhook samples. All of these were to our tracking number +1 972-846-9992 on 17 Oct 2026 (times US Eastern), from +1 469-238-1206, and none reached our webhook URL:
>
> A: I will review all the provided call logs and update you accordingly. This investigation may take some time.
>
> Additionally, please allow me to resend the webhook data so we can test the delivery and verify whether the events are reaching your webhook URL successfully. Our system automatically deletes webhook logs on a weekly basis, so I cannot yet confirm whether the logs for these events are still available. Resending the data will help us investigate the issue more effectively.
>
> Thanks for your patience and cooperation.
>
> Best regards,
> Brandon

## Not checked

The API was not tested after their reply. No API base URL, key or documentation link appears in
the message. No webhook resend has happened: they asked permission, and no one has answered.

## API test from the WHM server, 2026-10-20 about 10:02 UTC (Sol, Stefan's go-ahead)

WHM Terminal on `server.royalbully.net`, no real key used. Sol's reply:
`.scratch/leads-dashboard/briefs/callsling-api-test-2026-10-20/reply.md`.

- `curl -4 https://ifconfig.me/ip` → `173.214.169.34`
- POST `/api/all-calls`, no `AuthorizationToken` → HTTP 200, `{"status":"error","error":{"code":1001,"message":"HTTP Token: Access denied"}}`
- Same with `AuthorizationToken: Token api_key=not-a-real-key` → the same answer.

The 403 "Your server IP is not authorized" is gone from this server. A request with the real key is
not yet tested. From Lovable Cloud, the dashboard's API check still got the 403 at 07:52 UTC
(`callsling_connection.api_check_*`), as expected: its address isn't allowlisted.

## Webhook deliveries on record (`callsling_deliveries`, read 2026-10-20)

Seven, all `event: user.call`, `call_status: completed`: 43335931 (outbound, 17 Oct), 43336926
(inbound, 18 Oct), 43338422, 43339138, 43339250, 43340541, 43340954 (inbound, 19 Oct). None for the
busy calls 43335944 and 43335963 or the two 17 Oct texts. Only refusal on record
(`callsling_connection.last_refused_*`): 2026-10-18 09:49:41 UTC, "No X-Signature header".

## CallSling portal vs our webhook log, 17–20 Oct (Sol, read 2026-10-20 to 10:26 UTC)

Full tables: `.scratch/leads-dashboard/briefs/callsling-email-2026-10-20/gather-reply.md`.

- **Call Reports, all campaigns:** 9 calls. All reached our webhook except the two busy test
  calls 43335944 and 43335963.
- **Text Leads, all 11 campaigns:** 4 texts, none delivered: 4727485 and 4727505 (our tests,
  RoyalBully Agency), **4727684** (17 Oct 15:53, from 719-355-8139 to 972-885-6222, RoyalBully
  Agency) and **4727866** (18 Oct 11:04, from 214-587-9379 to 469-698-4304, Art HVAC).
- **Mismatch:** 43338422 shows "Missed, 0 s" in Call Reports; its webhook had `completed`, 25.
  Durations also differ by a few seconds on most calls (portal 16 vs webhook 44 on 43336926).
- 43335931's detail page says "Inbound call" but is tagged "outbound"; its webhook said Outbound.
- **Times:** pages show no time zone. Matching webhook receipt times, Art HVAC's 43336926 reads
  as US Central and RoyalBully Agency's 43335931 as US Eastern, so it may differ by company
  (inference).
- **Webhook Settings:** URL `https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-webhook`;
  ticked: ALL Events, Incoming Call, Outbound Call, Incoming Text, Outbound Text, Incoming Email,
  Outgoing Email.
- Our log keeps only the *latest* refusal (`callsling_connection.last_refused_*`), so refusals
  before 18 Oct 09:49 UTC can't be ruled out; text 4727866 came after it.

## Our reply, sent 2026-10-20 06:32:54 −0400 (10:32:54 UTC)

Sent by Sol (`--act`, second try; the first stalled on Roundcube's "Loading…" preview) from
general@royalbully.net to `Sling <support+idMEXEPE-E66K2@sling.zendesk.com>`, no Cc/Bcc, Sent
UID 16, signed Michael, Stefan's approval. Body: `briefs/callsling-email-2026-10-20/draft-reply.md`;
the sent copy matched it line for line (Sol's read-only copy, compared by Claude). The only
message in Sent that day. Said yes to the resend, listed delivered and missing calls and texts,
and asked five questions (busy calls, texts, extra settings, the 18 Oct refusal, 43338422's status).
