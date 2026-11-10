# ClickUp: is there a master list of Clients? (2026-11-10, #119)

Read through the claude.ai ClickUp connector, read only, workspace `9013428377`. Question: does
the team keep one list of Clients that holds each Client's trade, service area and owner's name,
which #119 could map to the app's Clients by id?

**Answer: no.** Nothing in ClickUp holds those three facts per Client. Details below.

## Workspace hierarchy (24 spaces, `clickup_get_workspace_hierarchy`, depth 2)

Places shaped like a list of Clients, and what each holds:

| Where | ID | What it is |
|---|---|---|
| Space **Clients** | `901313846958` | One folder per Client (Flying Cow Roofing, Branded Customs, Elheet Consulting, Farmers Basket, Medical Financial Freedom, Mobile Monkeys Garage, NU Solutions, Optor Tech, Royal Bully, San Antonio Plumbing Co, Super Star Entertainment DFW, The Plumbing House, Trinity Hearing, Trinity Repair, Adventure Rhyme, Local Legends, North Dallas Roofing, Omerta Tattoo, Sergio Theg, Trake Construction, The Wedge), each with the same work lists (Development, SEO, Social Media, Domain & Hosting, ...). Plus lists `🚀 Growth & Sales` (`901327637040`) and `Client Onboarding` (`901327685498`). Work tracking, not a register of facts. |
| Team Space › folder **Customers** | `90134346312` | One list per customer, slug names (andersonplumbing, oakpointhvac, trinityhearing, ...), mixed with non-Client lists (gmb, graphics, link-building, random, resources). Work tracking. |
| Team Space › list **Client Management** | `901327478932` | 6 tasks, all service templates (Website Optimization, Email Marketing, Blog and Editorials, SEO Optimization, Social Media Engagement, Rebranding). No Clients. |
| Growth & Sales › Account Management › **Active Retainers** | `901327637365` | 0 tasks. |
| Clients › **Client Onboarding** | `901327685498` | 0 tasks. |
| OverWatch › CRM › **Accounts** | `901327350654` | 8 tasks, all ClickUp template sample data (Acme, Buttercakes, Cat Dojo, Dog Dojo, Comp Tech, Feedfire, Tree Trucks, Yodoo), status `prospect`. |
| Team Space › folder **GBP Resources** | `901316587934` | One list per Google Business Profile (The Wedge, Junk Of America, Mobile Monkeys Garage, North Dallas Construction, Anderson Plumbing, Trinity Hearing ×3). Names only. |

Custom fields (`clickup_get_custom_fields`): space `901313846958` has none, and the workspace has
none. So no folder or task anywhere carries a trade, service area or owner field.

## Search (`clickup_search`)

- "client list": one hit shaped like a list, a chat message in **general chat**
  (`8ckw04t-13273`, message `80130049161697`, 2026 Feb 20): "Clients List", each Client's name
  with a Google share link to its business profile (SVL Insurance Group, San Antonio Plumbing,
  The Wedge, Anderson, North Dallas Construction, WB Roofing, Trinity Hearing ×3 locations). No
  trade, area or owner. Other hits: an Anderson Plumbing "current client list" in
  `go-high-level` chat (Anderson's own customers), and 2024 daily reports about a dashboard.
- "master list clients": master citation lists, a master SEO sheet, a phone-number sheet asked
  for in chat (2026 Sep 17), and the 2026-10-13 SyncUp notes doc (`8ckw04t-34613`). None is a
  register of Client facts.

## What it means for #119

No master list exists, so nothing is seeded: trade, service area and owner's name stay at None
yet for every Client, to be filled in per Client by #130's research. The GBP share links in the
chat message above could be a source for #130 (a profile shows its category and service area),
not a list to import.
