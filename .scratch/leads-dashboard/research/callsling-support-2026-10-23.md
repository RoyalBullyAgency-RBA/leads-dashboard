# CallSling support reply, read 2026-10-23

Read by Sol (Codex, `--job browse`, session 01a16967-65db-7473-b5d1-d621424a44d3) from
general@royalbully.net (Roundcube, Stefan's open tab), finishing 15:39 UTC, at Stefan's request.
Zendesk request **14046**. Follows `callsling-support-2026-10-22.md` (our reply, Sent UID 17).
Sol's full reply, with Inbox rows, searches and URLs: `../briefs/callsling-email-2026-10-23/reply.md`.

## New messages

Tech (Sling), Brandon, 2026-10-23 05:02:26/27 UTC (01:02 EDT), Inbox UIDs **29556, 29557**
(identical). Same subject, To and Reply-To as before; no Cc, no new attachment. Nothing else
from Sling or Zendesk after our reply; Sent still ends at UID 17.

## Brandon, verbatim (as copied by Sol)

```text
Hello Michael,

Thanks for the update.

I have reviewed your queries. Please see my responses below.

Calls: The issue is not fixed yet. The call improvements are still under development. We have noted the points you raised and will release the changes once they are ready.

I have reviewed your questions. Please see the responses below.

1. You named the busy-call event user.calls with calls.call_status. Every call delivery we have received, and your new payload page, use user.call with a call object. Is user.call correct for busy calls too?
A: Yes, busy calls use the same event name and payload structure as other calls. Only call_status changes—for example, "busy", "no-answer", or "completed".
The code we checked uses user.calls with a calls object.

{
  "event": "user.calls",
  "timestamp": 1792665000,
  "calls": {
    "call_id": 43335944,
    "caller_phone_number": "+12025550101",
    "call_date": "2026-10-22 10:30:00",
    "call_status": "busy", /* no-answer, completed */ only this value will change.
    "caller_city": "",
    "caller_country": "US",
    "caller_state": "",
    "direction": "Incoming",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 20153159
  }
}

2. Should busy and no-answer calls be sent? Could you check your delivery log for 43335944, 43335963, and 43349111 and tell us whether anything was sent and what response it got?
A: Yes, the system will send all calls.

3. On every completed inbound call, the webhook's duration is 2 to 28 seconds longer than Call Reports (43336926: 16 seconds in Call Reports, 44 in the webhook). Is this part of the fix due next week?
A: Correct.

4. Your page says a call can produce several status updates. We have only ever received one delivery per call. After the fix, will we receive each update, or only the final one?
A: You will receive only one update at the end of the call. There is currently a synchronization issue, and we are working on fixing it.

5. Your page mentions a 1-second timeout and no retries. Our endpoint can take a little over a second when it has been idle, though it has stored every delivery so far. Would a timeout on your side stop anything else, such as later updates for the same call?
A: The documentation incorrectly states a 1-second timeout. The actual webhook timeout is 10 seconds, with no automatic retries. A timeout is logged and does not prevent later webhook deliveries for the same call. An endpoint taking slightly over one second is within the configured limit.

If you have any further questions, please let me know.

Thank you for your cooperation and patience.

Thanks,
Brandon
```

## Against our questions

1. Event name: **contradictory.** "Same event name and payload structure as other calls", then a
   `user.calls`/`calls` sample from "the code we checked". Every call delivery we hold is
   `user.call`/`call`.
2. Busy/no-answer: "the system will send all calls"; **no delivery-log answer** for 43335944,
   43335963, 43349111.
3. Longer durations: part of the fix. No release date now ("once they are ready"; 22 Oct said
   end of next week).
4. One delivery per call, at the end.
5. **Timeout is 10 s, not 1 s**; no retries; a timeout doesn't block later deliveries.
- Resend after the fix (17 Oct to release): **not acknowledged.**
- They ask us for nothing.

## Our side since our reply (Lovable `query_database`, 2026-10-23 ~15:40 UTC)

`callsling_deliveries` after 2026-10-22 12:00 UTC: three, all stored.

| Delivery | Webhook | API row (sync) |
|---|---|---|
| text 4732715, 15:54:44 | `user.text` | n/a |
| call 43350981, 17:59:39 | `user.call`, completed, 67 s | **no-answer, 0** |
| call 43352248, 22:07:23 | `user.call`, completed, 7 s | **no-answer, 0** |

So no-answer calls do reach us, but labelled completed with a duration: the same mismatch as the
"Missed" ones (43338422, 43346176). Inference: the busy/no-answer calls that "never arrived"
may be a different pattern from these; unknown which status is true until their fix ships.

Our receiver: a `calls` object would be stored but listed as "Not a call" (`src/lib/messages.ts`,
`readWebhookCall`); the sync still records the call from the API.
