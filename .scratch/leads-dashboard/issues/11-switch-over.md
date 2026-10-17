# 11: How does each Client site switch to the app?
> **Moved to GitHub as [#11](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/11) on 2026-10-17.** This file is frozen; edit the issue.

Type: grilling
Status: open
Blocked by: 06
Map: [map.md](../map.md)

## Question

Sites keep saving their own copy until the app has proven itself (Stefan, 2026-10-15), and in
the end hold no email code at all. In what order do sites switch, what does each site's last
prompt change, how is a site checked after it switches, and what does "proven" mean before
the sites stop keeping a copy?

Also (from 05): what does the visitor see, and is the Message kept, when the app refuses the
send or is down?

## Comments

### 2026-10-15: today's rule for forms is ops ADR 0001 (noted, not yet applied)

`../royal-bully-ops/docs/adr/0001-client-sites-only-know-the-facade.md` (Stefan, 2026-10-15):
until the app exists, every site's form emails the Client's Facade email, never the Own email.
The facade's forward is then the only place that holds the Own email. Michael keeps his own
direct copy. The ADR says to supersede it here once the app takes over form delivery.

What this means for the switch-over:

- **What a site switches from** is "email to the facade", not "email to the Own email", for every
  site that has done step 3 of ops ticket 36. A site's last prompt change removes that email when
  it starts sending to the app.
- **Form leads can arrive twice.** If the capture pipe (ticket 03) goes live before a site
  switches, that site's form leads reach the app as Facade email Messages. They come from the
  site's sender address, not the person who filled in the form. Once the site also sends to the
  app, the same lead arrives twice unless the email stops at that moment. This matters for 06
  (the shape of a Message) and 08 (when two Messages are the same person).
