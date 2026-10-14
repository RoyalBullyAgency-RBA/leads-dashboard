# 10: How are Messages forwarded?

Type: grilling
Status: open
Blocked by: 01, 03, 07
Map: [map.md](../map.md)

## Question

The app forwards each Message by the Client's config. Each recipient gets their own copy, not
CC/BCC (Stefan, 2026-10-14). Settle: email through Resend from the Sender address or another;
how texts are sent (CallSling, another provider); GHL as a destination with tags (Stefan,
2026-10-15); what a recipient receives per Channel (a call: a summary? the recording?); what
happens when a send fails.

Also (from 03): when the Client replies to a forwarded email, does the reply go straight to the
sender, or back through the Facade so it's captured too?

Stefan, 2026-10-15: capture the reply too ("capture both"). Reply-To lists both the person and
the Facade, so the reply reaches the person directly and a copy comes to us; nothing we run can
delay it. Store everything now; what to do with it can come later.
