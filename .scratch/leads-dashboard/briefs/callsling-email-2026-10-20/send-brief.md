# Send our reply to CallSling support from general@royalbully.net

Stefan approved sending this reply on 2026-10-20. The exact text is in
`.scratch/leads-dashboard/briefs/callsling-email-2026-10-20/draft-reply.md`, between the
`---BODY---` and `---END---` lines (those two lines are not part of the email).

## How to get there

As in your earlier run today: WHM `https://173-214-169-34.cprapid.com:2087` → List Accounts →
royalbully.net → cPanel → Email Accounts → general@royalbully.net → Check Email (Roundcube).
If WHM shows a sign-in page, check once a minute for up to 10 minutes for Stefan to sign in;
never sign in yourself.

# Authorised actions

1. In general@royalbully.net's Inbox, open message **UID 29501** (from Tech (Sling)
   <support@sling.zendesk.com>, 2026-10-20 03:36 EDT, subject `[Sling] Re: API access blocked:
   "Your server IP is not authorized"`). Opening it marks it read; that's fine. Don't open
   29495 or 29496.
   On the first try (2026-10-20 10:29 UTC) the preview pane stayed on "Loading…". So open the
   message in full view instead: in the Roundcube tab, keep everything in the address up to and
   including the session part (`/cpsess…/3rdparty/roundcube/` or whatever path Roundcube is on)
   and set the query to `?_task=mail&_mbox=INBOX&_uid=29501&_action=show`. If that also stays
   blank, reload the page once. If it still doesn't load, stop and report what you saw (page
   title, any error text).
2. Press **Reply** (not Reply all) and check the compose form:
   - From: general@royalbully.net
   - To: exactly `support+idMEXEPE-E66K2@sling.zendesk.com` and no one else. If Roundcube
     fills in another address (for example support@sling.zendesk.com), stop without sending
     and report what it filled in.
   - No Cc or Bcc.
   - Subject: keep what Roundcube fills in (it should start `Re: [Sling] Re: API access blocked`).
   - No attachments.
3. Put the body text at the very top of the message, above any quoted text, exactly as written
   (same line breaks; plain text is fine). Leave the quoted original below it as Roundcube adds it.
4. Press **Send**, once.
5. Check the Sent folder: the new message is there, with its To, subject, time and UID, and its
   first and last lines match the body ("Hello Brandon," … "Michael").

Nothing else: no other messages, drafts, folders, flags or settings.

## Reply

Status; what the compose form showed before you sent (From, To, Cc, Subject); whether Send
went through; the Sent-folder evidence from step 5.
