Part of #12

## Problem Statement

Each Client's contact setup (Facade email, Own email, Facade phone, Own phone, and where each Facade email forwards) is spread over the Client Contacts page in royal-bully-ops, CallSling, and our mail server. Stefan wants the leads dashboard to become the one place a Client's setup is seen, and later changed. That needs to happen without risk: this first step changes nothing on WHM, cPanel or InterServer, and nothing about how mail or calls are routed today.

The app today has one config field for this, the Facade email. It can be edited, which goes against the read-only rule. Five Clients that have Facade email work (Trinity Hearing, Home Base Roofing, Adventure Rhyme, The Wedge, Omerta Tattoo) aren't in the app at all, because Clients were seeded from CallSling.

## Solution

Read-only config pages in the agency view:

- **A Global page** shows what applies to every Client: the global forward to mjk@royalbully.net, and the spam check as "not yet".
- **Each Client's config page** shows its contacts, each tagged with where it comes from:
  - **Facade emails**, each with where it forwards today
  - **Own email and Own phone**
  - **Facade phones**, read from the CallSling connection

```
Agency view
├── Global            forward every lead to mjk@royalbully.net · spam check: not yet
└── Flying Cow Roofing                         copied from Client Contacts, as of 18 Oct
      Facade email   info@flyingcowroofing.com   → wayne@…, mjk@royalbully.net   (Client Contacts)
      Own email      wayne@flyingcowroofing.com                                  (Client Contacts)
      Facade phone   the CallSling numbers seen for its company                  (CallSling)
      Own phone      the owner's number                                          (Client Contacts)
```

Until editing exists in the app, the **Client Contacts page** stays the record. The app shows a copy, dated with the Client Contacts version it came from, so nobody mistakes it for live. Facade phones aren't copied: they mirror what CallSling sends, so CallSling settings stay CallSling's and ours stay ours.

Visual of the agreed shape: [Facade Email Config Questions](https://claude.ai/artifact/Pb9zJwj1rZwyD6p4iakWx9) (private to Stefan).

## User Stories

**Global**

1. As Stefan, I want a Global page in the agency view, so that I see in one place what applies to every Client.
2. As Stefan, I want the Global page to show that every lead is forwarded to mjk@royalbully.net, so that Michael's copy is visible as a setting rather than buried in each Facade's forwards.
3. As Stefan, I want the Global page to say the global forward is set on each Facade on our server today, so that I know the app shows it but doesn't send it.
4. As Stefan, I want the Global page to show the spam check as "not yet", so that I know no Message is filtered today.
5. As Stefan, I want every Client's config page to show what it gets from Global, so that I don't have to look in two places.

**A Client's config page**

6. As Stefan, I want each Client's config page to show its Facade email or emails, so that I see the addresses Royal Bully gives out for it.
7. As Stefan, I want each Facade email to show where it forwards today (for example → wayne@flyingcowroofing.com, mjk@royalbully.net), so that I see today's routing before interception changes it.
8. As Stefan, I want each Client's Own email shown, so that I see where its email really goes.
9. As Stefan, I want each Client's Own phone shown, so that I see where its calls really ring.
10. As Stefan, I want each Client's Facade phones shown from the CallSling connection, so that they always match CallSling and nobody types them in.
11. As Stefan, I want each field marked "ours" (Facade email, Facade phone) or "theirs" (Own email, Own phone), so that I can tell what Royal Bully owns from what the Client owns.
12. As Stefan, I want each field tagged with where it came from (Client Contacts or CallSling), so that I know which place to check or change.
13. As Stefan, I want the config page dated with the Client Contacts version it was copied from (e.g. "as of 18 Oct"), so that nobody mistakes the copy for live.
14. As Stefan, I want a field with nothing set up to say "none yet", so that a missing value is clearly missing and not a loading error.
15. As Stefan, I want a value that Client Contacts marks as unconfirmed shown as unconfirmed, so that the app doesn't look more certain than its record. **(inferred)**
16. As Stefan, I want no Save buttons or editable contact fields on the config page, so that nothing can be changed by accident while the app isn't the record.
17. As Stefan, I want the config page to say where to change a value today (the Client Contacts page, or CallSling for phones), so that I know where changes go while the app is read-only.
18. As Stefan, I want a Client with no CallSling company to show "No CallSling" for Facade phones, so that a Client without phones still has a complete page.
19. As Stefan, I want a CallSling number shown only after a call to it has reached the app, with the page saying so, so that I understand why a number might be missing. **(inferred)**

**Clients**

20. As Stefan, I want Trinity Hearing, Home Base Roofing, Adventure Rhyme, The Wedge and Omerta Tattoo added as Clients, so that every Client with Facade email work has a config page.
21. As Stefan, I want Home Base checked against CallSling's "North Dallas Roofing" before it's added, so that one business doesn't become two Clients.
22. As Stefan, I want the new Clients in the switcher and the Clients list like any other, so that nothing distinguishes them except what's set up.
23. As Stefan, I want a Client's name to stay the app's own (e.g. "Drainiacz"), with the Client Contacts spelling ("Drainiacs") only used to find which Client its contacts belong to, so that the copy doesn't rename Clients. **(inferred)**
24. As Stefan, I want to keep adding and renaming Clients as today, so that the read-only rule covers contact config only, not the Client list.

**The copy**

25. As Stefan, I want Claude to refresh the copy from the Client Contacts page when it changes, so that the app follows the record until editing exists.
26. As Stefan, I want a refresh to replace the whole copy for that version, not merge into it, so that a contact removed from Client Contacts disappears from the app too.
27. As Stefan, I want Client contact details to live only in the database, not in repo files, so that they aren't duplicated into this repo (the "link, never copy" rule in `docs/agents/ops-dependencies.md`).
28. As Stefan, I want the Facade email the app already stores per Client replaced by the copy, so that there's one Facade email record, not two.

## Implementation Decisions

**Stefan's decisions (2026-10-19/20 grilling, this session; recorded on #12):**

- This effort is read-only: no change on WHM, cPanel or InterServer, and no contact config is edited in the app.
- No emails in this effort. Reading the copies that land in mjk@ would need Michael's password or a root key in the app; both were rejected for a temporary step.
- Config lives in the agency view. Global settings apply to every Client; per-Client exceptions are pinned for much later.
- Client Contacts stays the record until editing exists in the app; then the app takes over and Client Contacts retires.
- Facade phones mirror CallSling; the app routes no calls. CallSling's API has no way to change forwarding (`research/01-callsling-claude.md`, §4), and Stefan wants no invented behaviour.
- One domain, one Client "for the most part, unless needs emerge".
- Channels stay separate: form, email, call, text (glossary on `main`).

**Claude's calls:**

- **Contacts module (deep, one interface):** a module that turns a Client's stored contact rows, the global settings, and the routing's seen CallSling numbers into one Client contact view: Facade emails with forwards, Own emails, Own phones, Facade phones, each with its origin, ownership and status, plus the as-of version. The config page and the Global page only render it. The Facade phone list reuses the routing's existing seen-numbers-per-company output, filtered to the companies linked to the Client. It adds no new CallSling reading.
- **Schema:**
  - A Client contacts table holds one row per contact: Client, kind (Facade email, Own email, Own phone), value, the addresses a Facade email forwards to today, status as Client Contacts gives it, and the Client Contacts version and date it was copied from.
  - A one-row global settings table holds the global forward address(es), with the same version and date.
  - Both are read by anyone signed in and written by nobody from the browser: no insert or update grants to `authenticated`, which makes "read-only" a database rule, not just a missing button. RLS on, nothing granted to anon, as `check:migrations` requires.
- **The existing Facade email field:** the editable field on the config page goes. The Clients table's Facade email column stops being read; a later migration may drop it. Any value saved there is checked against the copy, and a difference is reported on the PR, not silently lost.
- **New Clients:** the five are added by a migration (Client names only, no contact details), after the Home Base / North Dallas Roofing check. If they turn out to be the same business, Home Base's contacts go to that Client and Stefan gets a `needs-info` issue about the name.
- **The copy is a data step, not a migration:**
  - Claude reads the Client Contacts page source (`../royal-bully-ops/.scratch/lovable-email/pages/email-status.html`, v43, 18 Oct) and writes the rows to the live database.
  - Each write replaces that version's rows in one transaction. Refreshes are repeated the same way.
  - The live write is a live step and needs Stefan's go-ahead when reached (`docs/agents/lovable-cloud.md`). The PR records which version was copied and the row counts, never the values.
- **Name matching for the copy:** a small, explicit mapping from Client Contacts names to app Clients ("Drainiacs" → Drainiacz, "John's" → Johns Roofing, "Nu Sunn Solar" → Nu Sunn), kept with the data step. An unmatched name stops the copy instead of creating a Client.
- **Global page:** a new agency-view page beside Clients, CallSling and Unassigned.

## Testing Decisions

- **What makes a good test:** behaviour seen from outside. That means what the pages show for given stored rows, deliveries and links, and that the browser makes no writes, not how the contacts module is put together or which Supabase calls it makes.
- **Seam 1, the contacts module, with Vitest:** given contact rows, global settings, Clients, CallSling links and deliveries, it returns each Client's contact view. Prior art: `routing.test.ts` and `messages.test.ts`, which feed deliveries through routing. Cases:
  - Facade emails with their forwards, Own email and Own phone, each with origin and ownership
  - Facade phones from deliveries of the Client's linked companies only; a Client with two companies (Art) gets both companies' numbers
  - a Client with no CallSling company; a Client with nothing copied ("none yet" for each field)
  - the Global forward applied to every Client
  - the as-of version taken from the rows
  - an unconfirmed value kept unconfirmed
- **Seam 2, the pages, with Playwright against the fake backend:** prior art is `e2e/clients.spec.ts` and `fake-backend.ts`, which gains the two new tables. Cases:
  - Flying Cow's config page shows each field with its tag, ownership and the as-of date
  - the page has no Save button and no editable contact field, and the backend records no writes after browsing it
  - the Global page shows the forward and "spam check: not yet"
  - the five new Clients appear in the list and the switcher
  - a Client with nothing set up shows "none yet"

  Screenshots go to `.scratch/leads-dashboard/screens/<ticket>/`.
- **Migrations:** `npm run check:migrations`: RLS on both new tables, nothing granted to anon, and no insert or update grant to `authenticated` on them.
- **The data step** is checked by reading the live tables back after the write (row counts per Client against the page), reported on the PR.

## Out of Scope

Each of these comes later and gets its own go-ahead:

- **Emails in the app**, including reading the mjk@ copies (dropped: needs Michael's password or root in the app).
- **Interception**, its own effort: our server hands each email to the app first, through the domain's catch-all and Facade addresses. Already decided for it:
  - every email kept word for word, attachments included
  - a Message's Client found by the domain it was sent to
  - Channel email, or form when it's a site's form notification
  - the spam check as a label first, then holding clear spam
  - the spam check is AI with a one-line reason; unsure mail is forwarded; a person's decision always wins and is never overwritten by the AI
- **The app forwarding**, also decided ahead:
  - sent from royalbully.net, with Reply-To set to the person and the Facade (#10)
  - per-Client forward lists plus the global forward
  - mail to unknown addresses forwarded unless it's clearly spam, so a sender's typo isn't a missed lead
  - tests reach only Stefan
  - loop and duplicate protection: the Client's replies are stored, not forwarded
  - a bounced forward flagged on the Client's page
- **Editing contact config in the app (CRUD)**, at which point Client Contacts retires; per-Client exceptions to Global settings; "Add domain" through InterServer's API (#13).
- **A confirmation email to the person who wrote in.** Stefan raised it for "tactile feedback", but it reopens the 2026-10-10 decision that scrapped visitor emails (ops ticket 18). It's Stefan's and Michael's to raise.
- **Text alerts to a Client's phone** (#10), and **any call routing** by the app.
- **Reading a visitor's name and phone out of form emails** (#41, #6).
- **What a Client's view (analysis) shows**, settled separately in #39.
- **Access rules**, still deferred (#12).

## Further Notes

- Source of the facts: Client Contacts v43 ([page](https://claude.ai/artifact/XfBHcA2MepXbJu3RLcwqKJ), source in royal-bully-ops), as of 18 Oct; no newer version existed on 2026-10-20. Every confirmed Facade has also forwarded to mjk@royalbully.net since 16 Oct.
- Trake and Adventure Rhyme have no Facade email yet (ops ticket 36, waiting on Michael); The Wedge and Omerta are hosting only. Their pages show what Client Contacts records, mostly "none yet".
- The step after this one, interception, is the first to change our server. It starts with the spam check as a label only, so Stefan can see how it judges real mail before it holds anything.
- Stefan's working rule for these specs: the shape is his, including how the app is built where that affects what comes after; the implementation underneath is Claude's.

