# 02: Which jobs CRMs do the Clients use, and what can we read from them?
> **Moved to GitHub as [#2](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/2) on 2026-10-17.** This file is frozen; edit the issue.

Type: research
Status: resolved
Blocked by: none
Map: [map.md](../map.md)

## Question

Reconciliation (which jobs came from our Leads) covers every Channel and reads each Client's
jobs CRM through an API (Stefan, 2026-10-15). Before the Lead record's shape is settled:

- Which jobs CRM does each current Client use (Jobber, Housecall Pro, ServiceTitan, GHL, a
  spreadsheet, none)? Sources: ClickUp, the ops repo, reports.royalbully.com's client list.
- For each CRM in use, what does its API give per job and per customer: phone numbers, email,
  name, address/city, job date, status, revenue? Auth model (OAuth per Client, API key)? Push
  (webhooks) or poll?
- What does the Lead need to keep so a match is possible for each of them?

Prior art: reports.royalbully.com (Lovable `1bda8190`) reads Jobber (OAuth), Housecall Pro,
OakPoint sync and CSV uploads, and matches by phone, fuzzy name, city within 3 days, then a
first-time customer within 2 days (`src/components/ClientMatchReportsTab.tsx`).

## Answer

Researched by Sol (GPT-6.1 Sol, research job with read-only ClickUp, 2026-10-15); full findings
with sources in [research/02-jobs-crms.md](../research/02-jobs-crms.md). Status: partial.

- **Known jobs CRMs:** Flying Cow uses AccuLynx (reports.royalbully.com takes CSV uploads; its
  API link is pending), Oak Point uses Housecall Pro, Anderson used Jobber. Trake, Art
  Electric, Home Base and the rest: unknown. San Antonio moved its site widgets from
  ServiceTitan to Housecall Pro. No Client is known to keep jobs in a spreadsheet or nothing.
- **Every CRM in play has an API with what matching needs** (customer phones, emails, names,
  service address and city, job dates, status, money), and webhooks too. Access differs:
  Jobber is OAuth per account; Housecall Pro needs its MAX plan and an API key; AccuLynx a key
  per location plus AppConnections; GHL a sub-account token; ServiceTitan tenant credentials.
- **What each Lead must keep (feeds 06):** the Client; every phone and email as given and
  normalised, with which Message it came from; full name and company; service address apart
  from billing; each Message's Channel, provider id and times; where each identifier came from
  (typed by the visitor, caller id, email sender, read from a transcript), never confusing the
  Facade number with the caller's; and any CRM ids once known. Unknown stays unknown.
- **Prior art corrected:** reports.royalbully.com's "first-time customer" counts names in the
  uploaded file only, and its last pass needs a phone match within 0–2 days after the call.
- **Not settled here (fog, "Reconciliation"):** which CRM status counts as a job won, which
  amount counts as revenue, which dates and evidence allow attribution; and a register per
  Client of active status, jobs CRM, account, plan and our access.
