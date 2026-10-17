# 06: What does every Channel hand the app?
> **Moved to GitHub as [#6](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/6) on 2026-10-17.** This file is frozen; edit the issue.

Type: grilling
Status: open
Blocked by: 01, 02, 03, 04, 05
Map: [map.md](../map.md)

## Question

Intake is agnostic: a new site or Channel joins without special knowledge (Stefan, 2026-10-15).
What is the one common shape of a Message as it arrives: which fields are common (name, phone,
email, city, text, time, Channel), how extras from each form are kept, how the sender says
which Client it belongs to, and what each Lead must keep so reconciliation can match it later
(see 02 when it's done)?

Also: is mail to unknown addresses at a Facade domain (a catch-all) captured (from 03)? Do
Channels inside a Client's own tools, like San Antonio's Housecall Pro chat, count (from 04)?
A chat's full transcript or a summary (from 04)?

Stefan, 2026-10-15: San Antonio Plumbing's current status (still a Client? Housecall Pro access
and plan?) is unknown to him.

Stefan, 2026-10-15:
- **Catch-all: yes.** Capture mail to any address at a Facade domain, recording which address.
- **Calls: capture everything** CallSling gives (recording, details) and transcribe every call,
  so it can be judged Lead or not and reconciled later.
- **A Channel inside a Client's own tool counts** when it can serve reconciliation; in the
  design, no work now.
- **Every source can arrive by API or by file import** (a Client may give an export instead of
  API access), for Messages and for jobs CRM data alike. An import must not create duplicates.

## Comments

### 2026-10-17: from royal-bully-ops (read, nothing applied there)

- **The form standard now waits on this ticket.** Stefan lifted the wait on 2026-10-17: forms
  get standardised before the email effort finishes, and their fields "must line up with" this
  ticket's common shape (`../royal-bully-ops/.scratch/site-contacts-and-forms/issues/01-show-our-facades-and-standard-forms.md`).
  Proposed minimum (ops ticket 23, still waiting on Stefan's yes): name and phone required,
  email and message optional, each site keeping its own extra fields. Michael (SyncUp,
  2026-10-14) wants forms expanded "as much information as we can possibly want", starting
  with John's Roofing, plus code-based spam filtering on form fills.
- **Sites already make their own ID per fill:** Trake's `submission_id` (ops ticket 23, shared
  `_shared/lead-intake.ts`), reused on every retry of one fill. That is the sender's own ID
  this shape needs for ignoring repeats; the other ten sites get it in the same rollout.
- **One Facade phone, one Client:** Michael's rule from the 16 Oct SyncUp (Stefan agreed): the
  owner's phone is shown nowhere, only the Facade phone, and no number is on two websites
  (ops ticket 46). So a Facade phone identifies its Client.

### 2026-10-17: grilling round 1 (Stefan's answers; Sol's review)

Questions and Stefan's verbatim answers: [briefs/06-round1-review/brief.md](../briefs/06-round1-review/brief.md);
Sol's review: [reply-sol.md](../briefs/06-round1-review/reply-sol.md).

- **"Message" was misread** as the notification email sent out (ops ticket 18's Resend change).
  Here it is only what comes in from a person; outgoing notification is ticket 10.
- **Q5, attribution: Stefan wants it** ("I'd like attribution"; hidden fields are one way, his
  words: "don't over-index on this"). Keep where the enquiry was made and what brought the
  visitor there, whenever known. Field names and transport are Claude's; which ad gets credit
  is reconciliation, later.
- **Open, re-asked in round 2:** Q1 (unidentified Client), Q2 (no contact details), Q3
  (unfinished forms), Q4 (sign-ups), Q6 (suspected junk kept for review: "seems like an easy
  choice", no option named), plus two Sol found missing: the form minimum and whether a rep can
  read a whole chat.
- **New scope raised by Stefan (Q3):** reminders to visitors who didn't finish a form, and
  "I'd like to interact with the lead as well". Not covered by the map; it would revisit the
  2026-10-10 decision scrapping visitor emails (ops ticket 18). Stefan's, with Michael.
- **Corrections from Sol:** chats can require contact details (Ridge does); a phone at Home
  Base's step 1 is unverified; mail to unknown addresses at a known Facade domain is already
  the catch-all decision.

### 2026-10-17: grilling round 2 (Stefan's answers so far)

- **Q1, CallSling companies that aren't Clients: take everything.** RoyalBully Agency is set up
  in the config like a Client ("treat Royal Bully as a client, even though it isn't"), the same
  config as every other. Anderson Plumbing, SVI Insurance Group and Mobile Monkeys Garage are
  taken too.
- **Q2, blocked callers: kept, marked as blocked.** Who sees them is not settled ("I don't know
  how to answer that question").
- **Q3, unfinished forms: no follow-up, "for compliance"; "just flag the status."** Read as:
  nobody is expected to contact a person who didn't press send; if such a record arrives it
  carries its status. Not yet confirmed.
- **Order (Stefan): "the first priority is just getting CallSling imported", one step at a
  time.** Q4–Q7 wait. This reopens the map's "building starts after the map" for one slice;
  Stefan to confirm with the overview page.

### 2026-10-17: Stefan's priorities (after the overview page)

- **CallSling first**, then the rest one step at a time. **"The priority right now is
  read-only"; second is spam filtering.**
- **Display everything for CallSling** for now ("we do filtering later"), **grouped by the
  CallSling campaign name.**
- **Forms: only basic single-step forms for now**, not multi-step ones.
- "Ridge" is the AI chat assistant's name on Trake Construction's site (`ChatWidget.tsx`,
  ticket 04), not a typo; say "Trake Construction's chat".
- Stefan thinks the questions are being asked wrongly; Sol asked for a back-and-forth on it
  ([briefs/06-round1-review/round2.md](../briefs/06-round1-review/round2.md)).
