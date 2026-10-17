# 07: What does a Client's config hold?
> **Moved to GitHub as [#7](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/7) on 2026-10-17.** This file is frozen; edit the issue.

Type: grilling
Status: open
Blocked by: 06
Map: [map.md](../map.md)

## Question

One place per Client is the source of truth. Which fields, and which are per Channel: business
details, Facade email and Facade number, Business address and Client's phone, recipients (the
Client, Michael, the team on that Client), email or text per recipient, on/off, GHL as a
destination with its tags, the jobs CRM link, the Client's domains with who controls their DNS
and the records they should have. A Client site is one Channel among others, never required
(Stefan, 2026-10-15).

## Comments

### 2026-10-15: from the ops grill of the Client Contacts page (noted for this ticket, not yet applied)

Source: `../royal-bully-ops/.scratch/lovable-email/issues/36-facade-emails-forward-and-capture.md`,
grill rounds 1–5, and `../royal-bully-ops/docs/adr/0001-client-sites-only-know-the-facade.md`.

- **Terms changed in the ops glossary (Stefan):** Facade email / Own email / Facade phone /
  Own phone. "Business address", "Facade number" and "Client's phone" are retired, but this
  ticket, ticket 03 and this repo's `GLOSSARY.md` still use them.
- **What counts as a Facade email (Stefan, round 4):** an address the site shows, whose mail runs
  through our server, and which isn't an obvious error (placeholder, typo, someone else's
  domain). Otherwise the Client has no facade yet. Only these can be captured (ticket 03).
- **"Forwarding" vs "verified" (Stefan, round 3):** a route check on our server (sends nothing)
  makes a facade "forwarding". It is "verified" once our server's log shows a real email accepted
  by the Own email's provider. Never a test email to a facade. This is a candidate status field
  for the config.
- **Facade phone is a lean, not a decision:** "any CallSling line is a Facade phone". Also parked:
  the numbers Clients hand out elsewhere.
- **No mailbox behind facades (round 2):** keeping a record of email leads is the capture
  script's job (ticket 03), not a mailbox's.

### 2026-10-17: from the 16 Oct SyncUp (`../royal-bully-ops/.scratch/meetings/2026-10-16-michael-readable.md`, 17:19)

- Stefan: the per-site phone checklist (is the site's number right, does CallSling forward to
  the right number) is deferred to this effort's config "if possible". The audit itself is ops
  ticket 46.
- Stefan: the config includes DNS so the internal tool can make changes when needed, through
  our own InterServer API key (see `../interserver-api/`).
- Michael's rule (Stefan agreed): only the Facade phone is shown anywhere, never the owner's,
  and no number is on two websites.

### 2026-10-17: CallSling is organised by company (Stefan, looking at the portal)

Stefan: in CallSling each campaign represents a company Royal Bully handles, and each campaign
has its phone number(s). Matches ticket 01: texts carry `company_id` and `campaign_id`, Call
Reports has a Company column, and the 2026-10-15 portal read lists companies with their
numbers (Flying Cow's campaign is named "WB Roofing"; Art has two numbers). So the config ties
a CallSling company to a Client, and every call or text names its company. Not every CallSling
company is a current Client: RoyalBully Agency's own two lines, Anderson Plumbing, SVI
Insurance Group and Mobile Monkeys Garage are there too (ticket 06, round 2 Q1).
