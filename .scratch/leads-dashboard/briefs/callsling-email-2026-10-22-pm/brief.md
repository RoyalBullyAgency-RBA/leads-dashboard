# Read the new CallSling (Sling) support email in general@royalbully.net

Stefan says an update has arrived on our webhook and on what is or isn't blocked, most likely
from Sling support on Zendesk request 14046. Read what's new and bring it back verbatim, and say
whether they ask us to send or do anything.

## How to get there

Stefan has the mailbox open in his Chrome right now: look for an existing Roundcube tab on
`server.royalbully.net:2096` and use it (don't close it; it isn't yours). Only if there is none,
follow royal-bully-ops `docs/agents/sources.md`, "Opening general@royalbully.net" (WHM
`https://server.royalbully.net:2087` → List Accounts → royalbully.net → cPanel → Email Accounts
→ general@royalbully.net → Check Email). If a sign-in page shows, never sign in: check once a
minute for up to 10 minutes for Stefan to sign in, then stop and say so.

If a message preview stays on "Loading…", open it in full view: keep the Roundcube address up to
and including its session path and set the query to
`?_task=mail&_mbox=INBOX&_uid=<UID>&_action=show`.

## Context

- Our last message to them: Sent UID 16, 2026-10-20 10:32:54 UTC, to
  `support+idMEXEPE-E66K2@sling.zendesk.com`. It accepted their offer to resend webhook data
  and asked: (1) are busy calls sent by webhook, under which event name; (2) are inbound texts
  sent by webhook, under which event name, with a sample payload; (3) does either need a setting
  beyond Webhook Settings; (4) was the request on 18 Oct 09:49 UTC a test from their side;
  (5) call 43338422 shows Missed, 0 s in Call Reports but its webhook said completed, 25 s:
  which is right.
- Their newest message we have read: Brandon, 2026-10-21 06:13 EDT, Inbox UIDs 29527 and 29528
  (duplicates): API key works in his console test; "I'll test the webhook and update you once
  the testing is complete." Don't repeat it.
- On 2026-10-20 they approved our server's outgoing IP (server.royalbully.net) for the API.
  Lovable Cloud's address is not allowlisted; our API calls now go through a relay on our server.

## What to bring back

1. Inbox rows newer than UID 29528: date, from, subject, UID, read/unread. Then search `sling`
   and `zendesk` (all folders if offered; don't save the search) and list results dated after
   2026-10-21 10:13 UTC the same way. Also list anything in Sent after 2026-10-20 10:32 UTC.
2. For every Sling/Zendesk message after 2026-10-21 10:13 UTC: date, from, to, cc, reply-to,
   subject, UID, attachment names, and the full new body verbatim (not the quoted history).
   Duplicates: say so and give both UIDs.
3. Map it to our five questions, and to: webhook testing or resend (done? when? which events?
   result?), what is or isn't blocked (which IPs, which endpoints, API vs webhook), any change on
   their side. Say which questions are still unanswered.
4. **Anything they ask us to send, do, confirm or change**, quoted exactly, with any deadline.
5. Links in those messages (URL text only; don't follow them). Don't open attachments.
6. If nothing from Sling is newer than UID 29528, say so and name any other message in the new
   rows that looks like a status update (from, subject, UID) without opening it.

Opening a Sling message marks it read; that's fine. Otherwise read-only: don't reply, move, flag,
label or delete anything.
