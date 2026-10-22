# List CallSling's calls and texts since 17 Oct, to compare with our webhook

We're about to tell CallSling support which events their webhook sends us and which it skips.
Our webhook log has only completed calls. Get CallSling's own record so the email rests on
more than our two test calls.

## Where

The CallSling portal in Chrome (callsling.com, already signed in as the agency login; it sees
every company). If it asks for a sign-in, stop and say so.

1. **Calls** (`/calls`, Call Reports): every call from 2026-10-17 to now (2026-10-20), all
   companies. For each: date and time as shown, company/campaign, caller number, tracking
   number, direction if shown, call status, duration, and the call ID (in the recording link,
   `recording-<id>`, or wherever the page shows it). Say which time zone the page uses, if it says.
2. **Texts** (`/text-leads`): every text from 2026-10-17 to now. The page has a campaign picker
   that may show one campaign at a time; go through each campaign that has texts in that range.
   Changing the picker only filters. Set it back to what it was when you arrived and say what
   that was. For each text: date and time, campaign, sender number, tracking number, direction
   if shown, and any ID.
3. Webhook Settings (look only): the webhook URL as shown, and which events are ticked,
   with their exact labels.

## Our webhook log (to compare against; don't repeat it back)

Received, all `user.call`, `completed`: 43335931 (outbound, 17 Oct), 43336926 (18 Oct),
43338422, 43339138, 43339250, 43340541, 43340954 (19 Oct). Nothing else since 17 Oct.

## Reply

The two lists as tables, then: which calls and texts in CallSling's list are **not** in our log
(by ID where there is one), and what they have in common (status, direction, company).
