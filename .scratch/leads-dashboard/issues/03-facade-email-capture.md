# 03: How does a Facade email reach the app before it's forwarded?
> **Moved to GitHub as [#3](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/3) on 2026-10-17.** This file is frozen; edit the issue.

Type: research
Status: resolved
Blocked by: none
Map: [map.md](../map.md)

## Question

Mail to a Facade email is captured on our own mail server, not by code on Client sites
(Stefan, 2026-10-15). Facade domains' MX points at our WHM/cPanel server (173.214.169.34).

- Can cPanel pipe each incoming message for an address (or a domain's catch-all) to a script
  that posts it to the app? Which cPanel/WHM features, what runtime the script gets, limits.
- What's lost or risky: attachments, size, spam already on the server, the script failing
  (does mail bounce, queue, or vanish?), loops when the app re-sends.
- Who sends the forward to the Business address afterwards: the server (as today) or the app
  through Resend? What each means for SPF/DKIM and reply-to.
- Facade emails on subdomains we control (Trake on Microsoft, Adventure Rhyme on Google):
  anything different?

Sources: `../royal-bully-ops/docs/agents/sources.md` (Interserver, WHM, cPanel, Resend),
ops ticket 36 (facades), cPanel/WHM documentation.

## Answer

Researched by Sol (GPT-6.1 Sol, research job, 2026-10-15) from cPanel, Exim, Resend and RFC
docs plus a read-only look at our WHM settings; full findings in
[research/03-facade-email-capture.md](../research/03-facade-email-capture.md).

- **Yes: cPanel can pipe each Facade email to a script** (Forwarders → Pipe to a Program, or a
  domain's Default Address for a catch-all). The script reads the whole message, attachments
  included, and can post it to the app. Our server: cPanel 138, AlmaLinux 8.10.
- **Capture before forward needs care.** A forwarder with two destinations (the Business
  address and the pipe) delivers each independently, so the client can get mail the app never
  stored. For "stored first", the forward has to come after the app has the Message.
- **Failure behaviour (Exim):** exit 0 means delivered; exit 75 means retry (for up to 4 days on
  our server's rule, then bounce); any other failure, or any output at all from the script,
  bounces the mail to the sender. A lost acknowledgement means a retry, so intake must ignore
  repeats.
- **Limits:** messages up to ~50 MB by cPanel default (our effective value unconfirmed);
  Resend sends up to 40 MB. SpamAssassin already runs on everything and rewrites spam
  subjects; mail rejected before routing never reaches the pipe.
- **Subdomain Facades (Trake, Adventure Rhyme):** same mechanism; each subdomain needs its own
  MX to our server while the parent keeps its provider (Trake: Proofpoint/Microsoft, Adventure
  Rhyme: Google, checked 2026-10-15).
- **Follows from the shape (Claude):** the app forwards through Resend after storing the
  Message, as for every other Channel, rather than the server forwarding. Ticket 10.
- **Raised for Stefan:** where the Client's replies go (straight to the sender, or back through
  the Facade so they're captured too): ticket 10. Whether mail to unknown addresses at a Facade
  domain (catch-all) is captured: ticket 06.
