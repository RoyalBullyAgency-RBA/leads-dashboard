# 06: What does every Channel hand the app?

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
