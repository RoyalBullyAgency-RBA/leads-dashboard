# CallSling support reply, read 2026-10-19

Read by Claude in Chrome from general@royalbully.net (Roundcube on `173-214-169-34.cprapid.com:2096`),
Stefan's request. Zendesk request **14046**, subject `[Sling] Re: API access blocked: "Your server IP
is not authorized"`, from "Tech (Sling)", To Michael Kypuros, Cc Support. Each reply arrived twice
(Roundcube UIDs 29473/29474 and 29475/29476). Our two messages (2026-10-17 12:17 and 23:28 EDT) are
quoted in the thread; see #24 for their content.

## Replies, verbatim

Oct 19, 2026, 02:17 EDT, Steven:

> We have forwarded the concern to our team. we will check and update you accordingly.

Oct 19, 2026, 02:35 EDT, Brandon (answers inline to our follow-up):

> 1. A: Due to security concerns, we are currently enabling API access upon request. We will update
> our documentation and application to reflect this process in the future. Could you please share
> your static cPanel server IP address so we can enable API access for you?
>
> 2. A: Webhook events are sent based on your configured webhook settings. We send all call details
> and events for both incoming and outbound calls, regardless of the call status.
>
> Could you please share a sample inbound call and a sample inbound text message, including their
> timestamps and relevant details? I will review the logs to investigate why these events were not
> delivered to your webhook URL and update you accordingly.

## Samples for the reply (from the 2026-10-19 Call Reports export, times US Eastern)

- Inbound call, busy, 0 s: from (469) 238-1206 to tracking (972) 846-9992, 17-Oct-2026 12:40,
  `call_id` 43335944 (`recording-43335944`).
- Inbound call, busy, 0 s: same numbers, 17-Oct-2026 12:58, `call_id` 43335963.
- Outbound call that *was* delivered as `user.call`: 17-Oct-2026 12:31, `call_id` 43335931.
- Inbound texts from (469) 238-1206 to (972) 846-9992, read from `/text-leads` (campaign
  RoyalBully Agency; picker set back to WB Roofing after): 17-Oct-2026 12:37 "Incoming test from the
  AI. Please ignore." and 12:58 "Test text from the Royal Bully leads dashboard (checking CallSling
  webhooks). No reply needed."

## Our servers' addresses (DNS, 2026-10-19)

- Webmail host `173-214-169-34.cprapid.com` → 173.214.169.34.
- `royalbully.net` and `mail.royalbully.net` → 64.20.37.102.
- Second server (Dedi.RoyalBully, Nu Sunn) `162-246-18-98.cprapid.com` → 162.246.18.98.

Which address a server's *outgoing* requests use is unproven: check from the server itself
(e.g. `curl https://ifconfig.me` in cPanel Terminal) before giving CallSling one.

## WHM `listips`, read 2026-10-19 (server `server.royalbully.net`)

Main address **173.214.169.34** (`enp38s0`, mainaddr 1). Extra addresses on the same NIC:
64.20.37.98 (unused), 64.20.37.99 (used), 64.20.37.100 (unused), 64.20.37.101 (used),
64.20.37.102 (used; `royalbully.net` points here). So 64.20.37.102 is this server, not a third one.
Outgoing requests default to the main address. Confirmed the same day by Codex at Stefan's
request: `curl -4 https://ifconfig.me/ip` in WHM Terminal returned 173.214.169.34
(royal-bully-ops `.scratch/callsling/research/outgoing-ip-2026-10-19.md`, commit 590cfa1).

## Our reply, sent 2026-10-19 08:53 (server time)

From general@royalbully.net to `support+idMEXEPE-E66K2@sling.zendesk.com`, signed Michael, Stefan's
request. Asked them to allow 173.214.169.34 for the API, and listed the two busy inbound calls, the
two inbound texts and the delivered outbound call above. Michael was told in the ClickUp DM
(`8ckw04t-13193`, message 80130103724435).
