# Review, Spec axis: branch `clients-and-connections` against `main`

Repo: the current working directory, a TanStack Start + Supabase (Lovable Cloud) app. The branch is checked out. The diff is `git diff main...HEAD`, also saved at `.scratch/leads-dashboard/briefs/27-review/change.diff`. For the commits, run `git log main..HEAD --oneline`.

The spec is #27 and the tickets are #28 to #32. Their full text is in `.scratch/leads-dashboard/briefs/27-review/spec-and-tickets.md`. Screenshots per ticket are in `.scratch/leads-dashboard/screens/<ticket>/`. You may open them.

You can run the tests read-only if useful:
- unit tests: `npx vitest run`
- typecheck: `node node_modules/typescript/bin/tsc --noEmit -p .`

Don't run the Playwright tests, which write files.

## Known deviations, stated by the implementers (judge whether each is acceptable)

- **#32:** a `callsling_numbers` row is written only when a Source label is first saved. The numbers themselves are listed from the stored deliveries. The ticket says the table "records each tracking number seen in a delivery".
- **#29:** the config page is in the agency view, and renaming happens in place on the Clients list.
- **#30:** company IDs are recorded by a database trigger, with a backfill.
- **#31:** the Unassigned count includes the deliveries the app couldn't read.

## Brief

Report:

(a) Requirements the spec or tickets asked for that are missing or only partly done.

(b) Behaviour in the diff that wasn't asked for (scope creep).

(c) Requirements that look implemented, but where the implementation looks wrong.

Quote the spec or ticket line for each finding, and give the file and line. Under 600 words.
