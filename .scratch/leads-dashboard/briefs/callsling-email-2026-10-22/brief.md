# Read new emails in general@royalbully.net (CallSling status update)

Stefan thinks a status update has arrived, most likely from CallSling (Sling) support on Zendesk
request 14046. Read what's new and bring it back verbatim.

## How to get there

Follow royal-bully-ops `docs/agents/sources.md`, "Opening general@royalbully.net": open WHM
`https://server.royalbully.net:2087` in Chrome (not the old cprapid.com address, which now fails
with a certificate error) → List Accounts → royalbully.net → cPanel → Email Accounts →
general@royalbully.net → Check Email (Roundcube). If WHM shows a sign-in page, check once a
minute for up to 10 minutes for Stefan to sign in; never sign in yourself. If he hasn't by then,
stop and say so.

If a message preview stays on "Loading…", open it in full view instead: keep the Roundcube
address up to and including its session path and set the query to
`?_task=mail&_mbox=INBOX&_uid=<UID>&_action=show`.

## Context

Our last message to them was sent 2026-10-20 06:32:54 −0400 (10:32:54 UTC), Sent UID 16, subject
`Re: [Sling] Re: API access blocked: "Your server IP is not authorized"`, to
`support+idMEXEPE-E66K2@sling.zendesk.com`. It said yes to their offer to resend webhook data and
asked five questions: (1) are busy calls sent by webhook, under which event name; (2) are inbound
texts sent by webhook, under which event name, with a sample payload; (3) does either need a
setting beyond Webhook Settings; (4) was the request on 18 Oct 09:49 UTC a test from their side;
(5) call 43338422 shows Missed, 0 s in Call Reports but its webhook said completed, 25 s, which
is right. Their newest message before that was UID 29501 (2026-10-20 03:36 EDT, Brandon);
don't repeat it.

## What to bring back

1. The newest 30 Inbox rows: date, from, subject, UID, read/unread. Then search `sling` (all
   folders if offered; don't save the search) and list every result dated after 2026-10-20
   10:32 UTC the same way.
2. For every Sling/Zendesk message after 2026-10-20 10:32 UTC: date, from, to, cc, subject, UID,
   and the full new body verbatim (not the quoted history). Duplicates: say so and give both UIDs.
3. Map their answers to our five questions above, and anything about the webhook resend (did
   they resend, when, which events), API access, or a change on their side. Say which questions
   went unanswered.
4. Any links in those messages (URL text only; don't follow them).
5. If no Sling message is newer than our reply, say so, and name any other message in the 30 rows
   that looks like a status update (from, subject, UID) without opening it.

Opening a message marks it read; that's fine for Sling messages. Otherwise read-only: don't reply,
move, flag or delete anything.
