# Read CallSling's own record of today's webhook test (look only)

CallSling support (Zendesk 14046) says they fixed incoming-text webhooks and asked us to retest.
At 2026-10-22 11:54:17 UTC we texted RoyalBully Agency's tracking number +1 972-846-9992 from
+1 469-238-1206, body "Webhook test from Royal Bully (automated, 22 Oct). Please ignore."
We are building a checked record of what CallSling sends before we reply. Bring back what the
portal shows; change nothing.

## Where

The CallSling portal in Chrome (callsling.com, already signed in as the agency login; it sees
every company). If it asks for a sign-in, stop and say so. Use your own new tab and close it at
the end.

1. **Webhook Settings** (`/webhook-settings`): the webhook URL as shown, whether the webhook is
   enabled, every event with its exact label and whether it is ticked, any campaign/company
   scope picker and its current value, and any other field on the page (signature key shown or
   masked; don't reveal or copy a key value, just say masked/shown). Don't press Save, Send test
   event, Generate, or anything else.
2. **Any webhook delivery log or history** the portal offers (look in the menus, Account, API
   Integration, Webhook pages). If one exists: every entry since 2026-10-17 (time, event or
   notification type, target URL, response status, error text). If none exists, say which menus
   you checked.
3. **Text Leads** (`/text-leads`): every text dated 2026-10-21 or later. The campaign picker only
   filters; go through each campaign that has texts in range, then set it back to what it was and
   say what that was. For each: date and time as shown, campaign/company, sender, tracking
   number, direction, body, and any ID. Say whether our 11:54 UTC test text is there.
4. **Call Reports** (`/calls`): every call dated 2026-10-21 or later, all companies: date and time
   as shown, company/campaign, caller, tracking number, direction, status, duration, call ID.
   Calls 43346176 and 43349111 should be among them; open each one's detail page and copy every
   field it shows, including any status history.

## Reply

Tables for 2–4, the settings exactly as shown for 1, and anything on any page about webhooks
that you didn't expect. Facts versus inferences, as usual.
