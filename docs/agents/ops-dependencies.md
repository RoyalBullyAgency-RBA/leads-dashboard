# What the dashboard reads from royal-bully-ops

This repo owns the leads dashboard: its plan, decisions, prototypes and code. Some facts it needs
are owned by the sibling repo `../royal-bully-ops`, which keeps them current. This page only says
where each one lives (Stefan, 2026-10-17: "a tree pointing to stuff", because copies go stale).

**Rules**

- **Link, never copy.** Don't paste an ops fact (an address, a phone number, a forward, a status)
  into this repo's files or issues. Write the link and read the target when the task needs it.
- **Go to ops for one named fact**, from the table below. The ops trackers (`.scratch/*/issues/`,
  `next-sessions.md`, Stefan's Chores) are not this effort's roadmap: never read them to answer
  what's next for the dashboard.
- **Say how fresh it is.** Each target records when it was last checked; report that date, and
  claim a live check only when you made one.
- **A moved or renamed target is fixed here**, in the same commit. `node scripts/check-ops-pointers.mjs`
  lists any path below that no longer exists (the pre-commit hook runs it when ops is cloned
  alongside).

| When the task needs | Read (paths from this repo's root) |
|---|---|
| Shared terms: Client, Client site, Contact point, Facade email, Own email, Facade phone, Own phone | `../royal-bully-ops/GLOSSARY.md`. Its **Lead** is one submission; this repo's `GLOSSARY.md` defines Lead differently and wins here. |
| A Client's facade email, own email, phones and whether forwarding is set up and verified | `../royal-bully-ops/.scratch/lovable-email/pages/email-status.html` (the Client Contacts page's source) |
| How a Client's mail is hosted (our server, Google, Microsoft 365) | `../royal-bully-ops/.scratch/lovable-email/pages/mail-setups.html` |
| Where Client site forms send today | `../royal-bully-ops/docs/adr/0001-client-sites-only-know-the-facade.md` |
| How client email works (MX, forwards, what's destructive) | `../royal-bully-ops/docs/email-primer.md` |
| Signing in to a system: InterServer DNS, WHM and cPanel, Resend, Lovable, GHL, GitHub, ClickUp | `../royal-bully-ops/docs/agents/sources.md`, the system's section |
| Finding what Michael or the team said or sent: ClickUp chats, DMs, SyncUp threads, files | `../royal-bully-ops/docs/agents/sources.md`, "ClickUp (connector)": channel and member IDs |
| A Client's business details (name, address, phone on the site) | The Client's own Lovable project; how to find them: the "Client facts" section of `../royal-bully-ops/docs/agents/sources.md` |
| The CallSling relay (ADR 0001): it runs on our server `server.royalbully.net`, whose outgoing address CallSling approved on 2026-10-20 (Zendesk 14046). Claude installs and changes it over SSH (`rb-server`) with Stefan's go-ahead; its DNS record is Sol's browser work. | Where it runs and how to install it: `relay/README.md`. The server and its outgoing address: `../royal-bully-ops/docs/agents/sources.md`, "royalbully.net email and hosting" |
| Where this effort came from (history only, not current) | `../royal-bully-ops/.scratch/leads-dashboard/issues/01-leads-dashboard.md` |
