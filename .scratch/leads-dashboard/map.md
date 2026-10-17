# Map: Royal Bully leads system

Label: wayfinder:map
Status: charted 2026-10-15. Open tickets are the files in `issues/`; the frontier is every one
that's open, unblocked and unclaimed:
`grep -H -E '^(# |Status:|Blocked by:)' .scratch/leads-dashboard/issues/*.md`

## In plain words

A refresher for anyone coming back to this. Update "Where we are" when a ticket closes.

**What this is:** the plan (nothing built yet) for an internal Royal Bully app that keeps every
Client's leads in one place, however they came in, and passes each one on to the Client.

**Words used here:**
- **Client:** a business Royal Bully markets for, such as Flying Cow Roofing.
- **Channel:** a way a lead reaches a Client: a website form, an email to the Client's Facade
  address, a website chat, or a call or text to the Facade number (a CallSling number).
- **Message:** one thing someone sent through one Channel: one form, one email, one call.
- **Lead:** the person behind those Messages. One person, one Lead per Client.

**Where we are (2026-10-17):** the fact-finding is done: how calls, texts, emails, chats and
forms can reach the app, and which job systems the Clients use (tickets 1–5). Next: decide what
the app keeps from every Message (6). After that: each Client's settings (7), spotting the same
person twice (8), setting aside spam and tests (9), passing leads on to Clients (10), and
moving each website over (11).

## Destination

An architecture spec for Royal Bully's leads system: what parts exist, how every Channel's
Messages get in, what the Client config holds, how Messages are forwarded, and what each Lead
keeps so commission reconciliation fits later. Building is separate and starts after the map
(Stefan, 2026-10-14).

## Notes

- Domain: Royal Bully Agency's Clients' Leads. Terms: this repo's `GLOSSARY.md` (Channel,
  Message, Lead), then `../royal-bully-ops/GLOSSARY.md` for the rest. Here a Lead is a person;
  in the ops glossary it's one submission.
- Every session loads `grilling` and `domain-modeling` unless a ticket's type says otherwise.
- Origin and requirements: `../royal-bully-ops/.scratch/leads-dashboard/issues/01-leads-dashboard.md`
  (Michael's SyncUp requirements, Stefan's central-config direction).
- Settled while charting (Stefan, 2026-10-14 and 2026-10-15):
  - **An internal tool in a new Lovable project**, synced to GitHub. Not reports.royalbully.com.
    Stefan creates it empty, syncs it to GitHub and pulls it into this repo (how he has done
    it before); joining the two is build work, not a ticket.
  - **Who signs in:** Royal Bully staff only. Clients get reports sent to them; a client login
    is pinned with client reports.
  - **The shape:** Client sites and phone numbers only collect; the app keeps, decides and
    forwards. No notification code stays on Client sites.
  - **Intake is agnostic:** a new site or Channel joins without special knowledge or bespoke
    prompting. Facade email is captured on our own mail server, not by site code.
  - **Every Channel's Messages count:** forms, Facade email, chat, and calls and texts to the
    Facade number (Royal Bully owns it; it's attributed to the Client). Channels differ only in
    mechanics (a call needs a recording and transcript).
  - **Forms stay on each site** (own look, own fields) and send what the visitor typed to the
    app in one step; the app keeps common fields plus the rest as extras.
  - **One Lead per person per Client**, holding each Message. Messages merge only when it's
    certain they're the same person (e.g. the same phone number).
  - **Sites keep their own copy** of submissions until the app has proven itself.
  - **Reconciliation against the Client's jobs CRM covers every Channel the same way**, not
    calls only, through an API connection per Client. The shape must hold it; building it is
    later.
  - **GHL is one more destination** for forwarding, per Client, with tags. The app stays the
    record of every Lead.
  - **Any Client fits,** with or without a Client site: a site is one Channel among others.
  - **Shape first; anything derived is deferred.**
  - **Store everything we can capture** (Client replies to forwarded email, by a Reply-To of
    both the person and the Facade; full call
    recordings and transcripts); what to do with it can come later (2026-10-15).
  - **Any source can arrive by API or by file import,** deduplicated (2026-10-15).
  - **Stefan accepts decisions.** Michael's input arrives through meetings; Stefan raises it.
- Prior art: reports.royalbully.com (Lovable `1bda8190`) matches CallSling calls to jobs from
  Jobber, Housecall Pro or CSV: phone, then fuzzy name, then same city within 3 days, then
  further passes (`src/components/ClientMatchReportsTab.tsx`; corrected detail in ticket 02).
  Oak Point is no longer a Client and Anderson probably isn't; Stefan expects the reports
  dashboard to need recreating (2026-10-15).

## Decisions so far

- [Can the app receive calls and texts from CallSling?](issues/01-callsling-calls-and-texts.md):
  probably, by its signed webhooks or its API; the API is blocked by an IP allowlist (not the
  key), events and text fields are unknown, and a call is known only after it rang through.
- [How do outside senders reach a Lovable Cloud app?](issues/05-reaching-a-lovable-cloud-app.md):
  through the app's edge functions, each sender with its own intake credential; no project can
  read another's database, so sites send and the app never pulls.
- [Which chats exist on Client sites?](issues/04-chats-on-client-sites.md): two. Trake's Ridge
  (own function, a Message once name and phone are confirmed) and San Antonio's Housecall Pro
  chat, which lands only in the Client's HCP inbox.
- [How does a Facade email reach the app?](issues/03-facade-email-capture.md): cPanel pipes
  each message to a script that posts it to the app; the app forwards after storing, since a
  plain two-way forward can't guarantee stored-first.
- [Which jobs CRMs do the Clients use?](issues/02-jobs-crms.md): AccuLynx (Flying Cow),
  Housecall Pro (Oak Point), Jobber (Anderson), the rest unknown; all have APIs with what
  matching needs, so each Lead keeps every phone, email, name and address with its source.

## Not yet specified

- **Reconciliation:** where the matching runs, which signals count for a non-call Message
  (email, name, city, time), and how a matched job is recorded; which CRM status counts as a
  job won, which amount as revenue, which dates and evidence allow attribution (Stefan's). A
  register per Client (active, jobs CRM, account, plan, our access) comes first. Waits on the
  Message shape (06); facts in 02.
- **The screen a rep uses:** what's on it and what they do there. A prototype for Stefan to try
  once the shape is settled.
- **Calls and chats in detail:** every call is transcribed (Stefan, 2026-10-15); still open: whether a call or chat with no contact
  details is a Message. Waits on the CallSling research (01).
- **Channels inside a Client's own tools** (San Antonio's Housecall Pro chat and booking):
  whether they count and how they'd reach the app. Graduates with 06 and 02.

## Out of scope

- Client-facing reports and the cost-benefit view: derived, pinned as a later effort.
- Recreating the reports dashboard (call-to-job matching, reports.royalbully.com): a separate
  later effort (Stefan, 2026-10-15). This map makes sure each Lead keeps what it needs.
- San Antonio Plumbing: status unknown; no work until someone raises it (Stefan, 2026-10-15).
- A client login: goes with client reports.
- The DNS "AI configure" button: an action on config data, deferred until the shape is set.
  The config still records who controls each domain's DNS (07).
- Redesigning Client sites' forms, and a shared form snippet: forms stay on each site.
- Building anything.
