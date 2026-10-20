## Parent

#52

## What to build

A Client's config page in the agency view shows its contacts, read-only:
- **Facade emails**, each with where it forwards today
- **Own email and Own phone**

Each value is marked "ours" (Facade) or "theirs" (Own) and tagged with where it came from (Client Contacts). The page shows the Client Contacts version and date it was copied from ("as of 18 Oct") and says where to change a value today. A field with nothing copied says "none yet", and a value Client Contacts marks as unconfirmed shows as unconfirmed.

The editable Facade email field goes, and nothing on the page can change contact config. The database enforces this too: the new contacts table is readable by anyone signed in and writable by no one from the browser. The rows are written later, by ticket 5's data step, so this ticket works from sample data in the tests.

Spec stories 6–9, 11–17, 27; the contacts module and schema are in the spec's Implementation Decisions.

## Acceptance criteria

- [ ] A migration adds the Client contacts table: RLS on, read by `authenticated`, no insert or update grant to `authenticated`, nothing granted to anon; `npm run check:migrations` passes and checks the missing write grants
- [ ] The contacts module turns a Client's rows into its contact view (Facade emails with forwards, Own email, Own phone; origin, ownership, status, as-of version), with Vitest cases for each, for "none yet" and for "unconfirmed"
- [ ] The config page renders that view: tags, ours/theirs, the as-of date, where to change each value
- [ ] The editable Facade email field and its save are removed; the Clients table's Facade email column is no longer read
- [ ] Playwright against the fake backend (which gains the table): Flying Cow's page with sample rows, a Client with nothing copied, no Save button, and no writes recorded after browsing; screenshots in `.scratch/leads-dashboard/screens/<this ticket>/`

