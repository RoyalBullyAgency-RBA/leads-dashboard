# ClickUp: is there a master list of Clients? (2026-11-10, #119)

Read through the claude.ai ClickUp connector, read only, workspace `9013428377`. Question: does
the team keep one list of Clients that holds each Client's trade, service area and owner's name,
which #119 could map to the app's Clients by id?

**Answer: no.** Nothing in ClickUp holds those three facts per Client. Details below.

## The raw reads

The first reads, on 2026-11-10, weren't kept. On 2026-11-11 the same calls were made again, and
each response is saved in [`clickup-client-master-list-2026-11-11/`](clickup-client-master-list-2026-11-11/).
Everything below cites those files.

| File | Read on | Call | What it returned |
|---|---|---|---|
| `01-workspace-hierarchy.json` | 2026-11-11 | `clickup_get_workspace_hierarchy`, `max_depth` 2, `limit` 50 | 24 spaces, `has_more: false` |
| `02-custom-fields.json` | 2026-11-11 | `clickup_get_custom_fields`, `space_id` `901313846958`, `include_workspace` true | `{"space_fields":[],"workspace_fields":[]}` |
| `03-tasks-in-client-shaped-lists.json` | 2026-11-11 | `clickup_filter_tasks`, `list_ids` `901327478932`, `901327637365`, `901327685498`, `901327350654`, closed included | 14 tasks, `has_more: false` |
| `04-search-client-list.json` | 2026-11-11 | `clickup_search` "client list", pages 1–3 | request and response for each page |
| `05-search-master-list-clients-2026-11-19.json` | 2026-11-19 | `clickup_search` "master list clients", pages 1–3 | request and response for each page |

Each response is saved exactly as the connector returned it, with nothing removed or annotated.
The 2026-11-11 copy of the "master list clients" search had message bodies replaced with notes,
so that search was run again on 2026-11-19 and its file replaces it. Search ranking had shifted
by then, so its hits differ in order and in part from the first run.

One limit: **the searches stop after page 3.** By then the hits are 2024 daily updates. Each
file's last response keeps its `next_cursor` (`1bkgvzmwaz6u35-5` in `04`, `dwnrlmwmdm2oz-7` in
`05`), so the next page can still be fetched.

## Workspace hierarchy (`01`)

These are the places shaped like a list of Clients, and what each holds:

| Where | ID | What it is |
|---|---|---|
| Space **Clients** | `901313846958` | One folder per Client, 21 in all: Flying Cow Roofing, Branded Customs, Elheet Consulting, Farmers Basket, Medical Financial Freedom, Mobile Monkeys Garage, NU Solutions, Optor Tech, Royal Bully, San Antonio Plumbing Co, Super Star Entertainment DFW, The Plumbing House, Trinity Hearing, Trinity Repair, Adventure Rhyme, Local Legends, North Dallas Roofing, Omerta Tattoo, Sergio Theg, Trake Construction and The Wedge. Each holds the same work lists (Development, SEO, Social Media, Domain & Hosting, ...). The space also has the lists `🚀 Growth & Sales` (`901327637040`) and `Client Onboarding` (`901327685498`). It tracks work. It isn't a register of facts. |
| Team Space › folder **Customers** | `90134346312` | One list per customer, with slug names (andersonplumbing, oakpointhvac, trinityhearing, ...), mixed with lists that aren't Clients (gmb, graphics, link-building, random, resources). Work tracking. |
| Team Space › list **Client Management** | `901327478932` | 6 tasks, all service templates (`03`): Website Optimization, Email Marketing, Blog and Editorials, SEO Optimization, Social Media Engagement, Rebranding. No Clients. |
| Growth & Sales › Account Management › **Active Retainers** | `901327637365` | 0 tasks (`03`). |
| Clients › **Client Onboarding** | `901327685498` | 0 tasks (`03`). |
| OverWatch › CRM › **Accounts** | `901327350654` | 8 tasks (`03`), all ClickUp template sample data (Acme, Buttercakes, Cat Dojo, Dog Dojo, Comp Tech, Feedfire, Tree Trucks, Yodoo), with status `prospect`. |
| Team Space › folder **GBP Resources** | `901316587934` | One list per Google Business Profile: The Wedge, Junk Of America, Mobile Monkeys Garage, North Dallas Construction, Anderson Plumbing, and Trinity Hearing ×3. Names only. |

The custom fields (`02`) are empty: the Clients space `901313846958` has none, and neither does
the workspace. So no folder or task anywhere carries a trade, service area or owner field.

## Search (`04`, `05`)

- **"client list"** (`04`):
  - One hit is shaped like a list. It's a chat message in **general chat** (`8ckw04t-13273`,
    message `80130049161697`, 2026-02-20) titled "Clients List". It gives each Client's name
    with a Google share link to its business profile: SVL Insurance Group, San Antonio Plumbing,
    The Wedge, Anderson, North Dallas Construction, WB Roofing, and Trinity Hearing ×3 locations.
    It has no trade, area or owner.
  - Message `80130101881910` in general chat (2026-10-09) asks the team to list, for each Lovable
    project, its domain, sending email and Client's email. That's contact config, not trade,
    area or owner, and the replies weren't read.
  - The other hits:
    - an Anderson Plumbing "current client list" in `go-high-level` chat (`80130019158462`,
      2025-04-11), which is Anderson's own customers;
    - two task names, `86ac1ykxx` and `86acx0tnn`;
    - the 2026-10-13 SyncUp notes doc;
    - 2024 daily reports.
- **"master list clients"** (`05`, read 2026-11-19) found:
  - master citation lists (`80130078346220`, 2026-06-24, and the SyncUp AI notes
    `80130097833784`, 2026-09-23);
  - a master sheet of backlink sites to set up for every Client (`80130019135772`, 2023-12-28);
  - a master SEO score sheet (`80130019137770`, 2024-05-08);
  - a phone-number sheet asked for in chat (`80130097500476`, 2026-09-22);
  - a citation tracking sheet (`80130099831307`, 2026-10-01);
  - the 2026-10-13 SyncUp notes doc (`8ckw04t-34613`) and the "Extract Permits to sheet" doc
    (`8ckw04t-16733`);
  - SyncUp AI notes from 2026-10-05, 2026-10-26 and 2026-11-12, and 2024 daily updates on CFI's
    inventory app (another client's project).

  None is a register of Client facts.

## What it means for #119

No master list exists, so nothing is seeded. Trade, service area and owner's name stay at None
yet for every Client, to be filled in per Client by #130's research. The GBP share links in
message `80130049161697` (saved in `04`, page 1) could be a source for #130, since a profile
shows its category and service area. They aren't a list to import.
