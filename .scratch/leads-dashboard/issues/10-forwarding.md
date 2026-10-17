# 10: How are Messages forwarded?
> **Moved to GitHub as [#10](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/10) on 2026-10-17.** This file is frozen; edit the issue.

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

## Comments

### 2026-10-17: from royal-bully-ops (`.scratch/lovable-email/next-sessions.md`, decided 2026-10-15 and 2026-10-16)

- **Michael's copy goes to mjk@royalbully.net** (a mailbox on our own server, so it lands even
  when Gmail or Yahoo rejects the Client's copy). Every confirmed facade forwards to the Own
  email and mjk@ today. Whether forms can drop Michael's direct copy waits on whether he reads
  mjk@ (ops ticket 42).
- **The Gmail problem is pinned for this effort:** Gmail rejects forwarded Gmail-sent mail (ops
  ticket 43, cause unproven). Both Claude and Sol recommend capture-and-resend, which is this
  ticket's shape. Forwards stay as they are until then.
