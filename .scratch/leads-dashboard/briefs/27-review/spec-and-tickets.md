# Issue #27
## Spec: Clients and connections (Client switcher, agency view, CallSling links, Unassigned)

## Problem Statement

Stefan's dashboard groups CallSling calls by CallSling's own companies and campaigns (#23). That isn't how Royal Bully thinks about its work. Royal Bully works per **Client**, and a Client is more than its CallSling company: it has config of its own (#7), and later its own Facade email and other Channels. Today the app has no Clients at all. A CallSling company's calls show up only because CallSling named it. Nothing says which Client a company belongs to, and nothing holds a Client's config. #26 settled the shape. This spec turns that decision into something to build.

## Solution

The app gets its own **Clients** and an **agency view** for setting them up, with a **Client switcher** in the header, like CallSling's. It replaces #19's campaign sidebar (prototype: [Leads Dashboard: Clients and Connections](https://claude.ai/artifact/4tSASdPiiffCGLHt5YBCrH)).

- **Agency first, then every Client** in the switcher. RoyalBully Agency is a Client like the others.
- **The agency view is for setup:** the Clients list (add, rename, open a Client's config page), the CallSling integration page (health, as today, plus which Client each CallSling company belongs to), and **Unassigned**.
- **A Client's view is for analysis:** only that Client's Messages, newest first, with the details alongside as today. It can be filtered by Source, and a Channels panel shows what feeds it.
- **Clients are seeded once** from CallSling's companies, then live in the app: added and renamed there. A Client may have no CallSling.
- **Each CallSling company is linked to one Client** on the CallSling page, and the link is stored in the database. Nothing is routed by names in code. A company that isn't linked doesn't lose anything: its Messages wait in Unassigned until it is.
- **Each Client has a config page** with its first fields (#7): name, its CallSling company (shown, changed on the CallSling page) and its Facade email.

## User Stories

1. As Stefan, I want a Client switcher in the header, so that I can move between the agency view and any Client the way I do in CallSling.
2. As Stefan, I want the switcher to list Agency first and then every Client alphabetically, so that I can find a Client fast.
3. As Stefan, I want RoyalBully Agency to be a Client in the switcher, so that Royal Bully's own calls are treated like any Client's (#6, Q1).
4. As Stefan, I want to land on the agency view when I sign in, so that I start from the overview.
5. As Stefan, I want the agency view's Clients list to show each Client with what's connected to it and how many Messages it has, so that I can see the setup at a glance.
6. As Stefan, I want the Clients seeded once from CallSling's companies, so that I don't have to type eleven Clients in.
7. As Stefan, I want the two "Art Electric & HVAC" companies seeded as one Client, flagged as needing my answer, so that the open question stays visible until I settle it.
8. As Stefan, I want to add a Client by name, so that a Client without CallSling can exist.
9. As Stefan, I want to rename a Client, so that the app uses Royal Bully's name for it, not CallSling's (Flying Cow Roofing, not "WB Roofing").
10. As Stefan, I want each Client to have its own config page, so that its config lives in one place (#7).
11. As Stefan, I want the config page to show the Client's name, its CallSling company with that company's campaign, and its Facade email, so that the first fields are visible and editable.
12. As Stefan, I want to set and change a Client's Facade email on its config page, so that it's ready when the Facade email Channel comes in.
13. As Stefan, I want the config page to link to the CallSling page for changing the CallSling link, so that each link is changed in one place only.
14. As Stefan, I want the CallSling page to list every CallSling company with its campaign and the Client it's linked to, so that I can see and change the routing.
15. As Stefan, I want to pick a Client, or "Not assigned", for each CallSling company, so that I decide where its Messages go.
16. As Stefan, I want a change to a link to take effect at once in the Client views and Unassigned, so that what I set is what I see.
17. As Stefan, I want a company CallSling sends from that the app hasn't seen before to appear on the CallSling page as not assigned, so that a new company is never silently dropped.
18. As Stefan, I want the CallSling page to keep its health checks (deliveries, keys, API access), so that nothing from #21 and #22 is lost.
19. As Stefan, I want an Unassigned page in the agency view, listing Messages from companies not linked to a Client, so that nothing waits unseen.
20. As Stefan, I want Unassigned to also list the deliveries the app couldn't read, so that those are kept visible as they are today.
21. As Stefan, I want Unassigned's count in the agency navigation, highlighted when it isn't zero, so that I notice when something needs linking.
22. As Stefan, I want a Message to leave Unassigned as soon as its company is linked, so that linking is the whole fix.
23. As Stefan, I want a Client's view to show only that Client's Messages, newest first, with details alongside, so that I can analyse one Client at a time.
24. As Stefan, I want a Client's view to show everything CallSling sent for a Message, as it does today, so that nothing is hidden by the new layout.
25. As Stefan, I want to filter a Client's Messages by Source (Google Organic, AI Agent - FB, ...), so that I can see where calls come from.
26. As Stefan, I want each Source chip to show its count, so that I can compare Sources at a glance.
27. As Stefan, I want a tracking number with no Source label yet shown by its number in the filter, so that unlabelled numbers can still be filtered.
28. As Stefan, I want to give each tracking number its Source label on the CallSling page, so that the labels match CallSling's while its API is closed to us.
29. As Stefan, I want a Client's view to have a Channels panel showing its CallSling company, campaign and numbers, read-only, with a link to the CallSling page, so that I can see what feeds the Client from its own view.
30. As Stefan, I want a Client with no Channels to say so plainly, so that an empty view isn't mistaken for a fault.
31. As Stefan, I want the chosen Client and Source to be in the address, so that I can link to a view and the back button works.
32. As Stefan, on a phone, I want the switcher and agency navigation to still work, so that I can check the dashboard away from my desk.
33. As anyone signed in, I want to see and change Clients and links, so that setup isn't blocked on access rules (access stays deferred, #12).

## Implementation Decisions

- **Links go by CallSling campaign ID, not company ID (Claude's call).** #26 asked for the company ID, but only two company IDs are known (RoyalBully Agency 36147, Art Electric & HVAC 43545). All 11 campaign IDs were read from the portal on 2026-10-18. Each company has exactly one campaign, so #26 allowed linking through the campaign "with the same result". Every call delivery carries both IDs, so each company's ID is recorded the first time one of its deliveries is read. Switching the key to the company ID later stays possible.
- **New tables:**
  - **Clients:** id, name (unique), Facade email (optional), a note shown as a flag (used for Art's open question), created at.
  - **CallSling companies:** keyed by CallSling campaign ID, with the campaign name, company name, company ID (optional) and the linked Client (optional; "Not assigned" when empty).
  - **CallSling numbers:** keyed by CallSling tracking number ID, with its phone number and its Source label (optional).

  Signed-in users read and write all three (insert and update; no delete in this spec). The anon role gets nothing.
- **Seed** (one migration, from CallSling's portal on 2026-10-18):
  - 11 Clients: Anderson Plumbing, Art Electric & HVAC (flagged: "Two CallSling companies with this name ring different phones. One Client or two?"), Drainiacz, Flying Cow Roofing, Johns Roofing, Mobile Monkeys Garage, North Dallas Roofing, Nu Sunn, RoyalBully Agency, SVI Insurance Group, Trake Construction.
  - 11 CallSling companies, by campaign ID: Anderson Plumbing 13080964, Art Electric & HVAC 13082737 and Art HVAC 13082801 (both Art Electric & HVAC), Drainiacz 13082853, Johns Roofing 13082851, Mobile Monkeys Garage 13082399, North Dallas Roofing Camp 13081252, Nu Sunn 13082339, RoyalBully Agency 13074392 (company 36147), Trake Construction 13082681, WB Roofing 13082531 (Flying Cow Roofing). Each is linked to the Client named above.
  - SVI Insurance Group has no campaign in CallSling, so it is a Client with no CallSling company.
- **Routing is a pure function over three inputs:** the stored deliveries (read into Messages as today), the CallSling companies with their links, and the numbers. It returns each Client's Messages, Unassigned (unlinked plus unreadable), the companies seen in deliveries but missing from the table, and each Client's Sources with counts. It extends the existing Messages module and is where the logic lives and is tested. A Message gains its tracking number ID; nothing else about reading a delivery changes.
- **Unknown companies:** a campaign seen in a delivery but missing from the table is shown on the CallSling page as not assigned, from the names in the delivery. Picking a Client for it inserts its row.
- **Pages** (TanStack file routes under the signed-in layout):
  - The agency Clients list. This is the landing page after sign-in, and the old messages address leads here.
  - A Client's config page.
  - Unassigned.
  - The existing CallSling health page, which gains the companies table and the numbers table.
  - A Client's view, with Source in the address.

  The campaign sidebar and "All messages" go. The app shell gets the switcher in its header and the agency navigation (Clients, CallSling, Unassigned) in its sidebar when the agency is chosen.
- **Data access:** browser reads and writes through the Supabase client, as the existing CallSling module does, in a new module beside it. The generated Database types aren't regenerated here (Lovable does that on sync), so the same untyped client is used.
- **Refresh:** pages that show Messages keep the 10-second refresh. Clients and links reload after each change made in the app.
- **Rollout:** the work lands on one branch. Merging to `main` reaches Lovable, which applies the migration; that needs Stefan's go-ahead.

## Testing Decisions

- **What a good test is:** it checks what Stefan sees or what the routing returns, never how a component is built. A test fed the same data should keep passing through any refactor.
- **Seam 1, the routing function (unit, Vitest):**
  - a linked company's Messages reach its Client
  - an unlinked or unknown company's Messages reach Unassigned
  - unreadable deliveries reach Unassigned
  - two companies linked to one Client merge
  - a link change moves the Messages
  - Sources group and count, and an unlabelled number falls back to its phone number
  - unknown companies are reported

  Prior art: the existing Messages unit tests, built on the real `user.call` delivery shape.
- **Seam 2, the pages (Playwright against the local dev server):** every Supabase request is answered by the fake backend, which now also serves and accepts writes to the three new tables. Prior art: the existing dashboard browser tests and their fake backend. Each ticket saves screenshots for its issue.
- No test touches the live database or CallSling.

## Out of Scope

- **Deleting a Client or a CallSling company.**
- **Access rules:** anyone signed in can change setup, as decided on 2026-10-17.
- **Texts (#25)** and fixing CallSling's inbound deliveries (#24).
- **The Facade email Channel itself:** only the field is stored here.
- **The rest of #7's config fields.**
- **A table view and filtering by caller phone number:** the next iterations Stefan named in #26.
- **Answering the Art Electric & HVAC question:** it's Stefan's, and it stays flagged on the Client.
- **Switching links to CallSling company IDs.**

## Further Notes

- Source labels for the 15 tracking numbers weren't captured when CallSling was read on 2026-10-18, and its API refuses us (#24). The labels are typed in once on the CallSling page; numbers appear there as deliveries arrive.
- Decided in [How is the app organised by Client?](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/26). Config fields from [What does a Client's config hold?](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/7). Written by Claude with `/to-spec` on 2026-10-18; Stefan approved the testing seams in advance ("should be fine for your suggestion").


# Issue #28
## Clients in the database, the Client switcher, and a Client's view

## Parent

#27

## What to build

The tracer bullet. Clients and their CallSling links exist in the database, seeded as #27 lists. The header has the Client switcher: Agency first, then every Client. Signing in lands on the agency view's Clients list, read-only for now, showing each Client with its CallSling company and Message count. Choosing a Client opens its view: only its Messages, newest first, with the details alongside as today. The campaign sidebar and "All messages" are gone, and the old messages address leads to the agency view. Routing lives in one pure function (#27, "Routing"), unit-tested. The fake backend serves the new tables.

## Acceptance criteria

- [ ] A migration creates the Clients and CallSling companies tables with #27's columns and access rules, and seeds the 11 Clients and 11 companies with their links
- [ ] The routing function sends a linked company's Messages to its Client, and two companies linked to one Client merge (unit tests)
- [ ] The switcher lists Agency, then Clients alphabetically; choosing one changes the address and the view
- [ ] Signing in, or opening the old messages address, lands on the agency Clients list
- [ ] A Client's view shows only its Messages, with the details panel and everything CallSling sent, as before
- [ ] Art Electric & HVAC shows its flag
- [ ] Playwright covers the switcher and a Client's view, with screenshots; existing tests are updated to the new layout and pass

## Blocked by

None (can start immediately)


# Issue #29
## Add and rename Clients, and each Client's config page

## Parent

#27

## What to build

On the agency Clients list, Stefan can add a Client by name and rename one. Each Client has a config page in the agency view showing its name (editable), its linked CallSling company with that company's campaign (read-only, linking to the CallSling page) and its Facade email (editable, saved). The Facade email column joins the Clients table.

## Acceptance criteria

- [ ] Adding a Client puts it in the list and the switcher; a blank or duplicate name is refused with a message
- [ ] Renaming a Client updates the list, the switcher and its view
- [ ] The config page saves the Facade email and shows it again on reload
- [ ] The config page shows the linked CallSling company and campaign, or "No CallSling" (SVI Insurance Group)
- [ ] Playwright covers add, rename and Facade email against the fake backend's writes, with screenshots

## Blocked by

- #28


# Issue #30
## Link CallSling companies to Clients on the CallSling page

## Parent

#27

## What to build

The CallSling page in the agency view keeps its health checks and gains the companies table: each CallSling company, its campaign and the Client it's linked to, with a picker to choose a Client or "Not assigned". A campaign seen in a delivery but missing from the table appears there, from the names in the delivery, as not assigned. Picking a Client for it inserts its row. The company ID is recorded once a delivery reveals it.

## Acceptance criteria

- [ ] Every seeded company is listed with its campaign and its linked Client
- [ ] Changing a link saves it, and the Client views follow at once
- [ ] A company known only from a delivery is listed as not assigned, and linking it saves a new row
- [ ] The existing health checks still show and refresh
- [ ] Unit tests cover unknown-company detection; Playwright covers relinking and an unknown company, with screenshots

## Blocked by

- #28


# Issue #31
## Unassigned in the agency view

## Parent

#27

## What to build

An Unassigned page in the agency view. It lists Messages from CallSling companies not linked to a Client, plus the deliveries the app couldn't read, with the same table and details as a Client's view. The agency navigation shows Unassigned's count, highlighted when it isn't zero.

## Acceptance criteria

- [ ] An unlinked or unknown company's Messages appear in Unassigned and in no Client's view (unit and browser tests)
- [ ] Deliveries the app couldn't read appear in Unassigned, marked as today
- [ ] The count shows in the agency navigation and is highlighted when it isn't zero
- [ ] With nothing unassigned, the page says so plainly
- [ ] Playwright screenshots of both states

## Blocked by

- #28


# Issue #32
## Filter a Client's Messages by Source, and its Channels panel

## Parent

#27

## What to build

Filtering a Client's Messages by Source. The CallSling numbers table records each tracking number seen in a delivery, with an editable Source label (the API that would supply them is closed, #24). The CallSling page gains a numbers section, grouped by company, for typing the labels in. A Client's view gains Source chips with counts: All first, then each Source. An unlabelled number shows as its phone number. The view also gains a Channels panel: its CallSling company, campaign and numbers with their Sources, read-only, linking to the CallSling page, or "No Channels connected".

## Acceptance criteria

- [ ] A migration adds the CallSling numbers table with #27's access rules
- [ ] Numbers seen in deliveries are listed on the CallSling page under their company, and a Source label saves
- [ ] A Client's view shows Source chips with counts; choosing one filters the table and is kept in the address
- [ ] An unlabelled number is offered by its phone number
- [ ] The Channels panel shows what feeds the Client, or says nothing does
- [ ] Unit tests cover Source grouping and the fallback; Playwright covers labelling and filtering, with screenshots

## Blocked by

- #28
- #30


