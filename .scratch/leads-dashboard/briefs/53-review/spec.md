# Review: does the change match the spec? Ticket #53

You're reviewing one commit in the repo at your working directory (a git worktree of
`RoyalBullyAgency-RBA/leads-dashboard`, branch `client-contacts`, commit `80488f8`). The diff
against `origin/main` is in `.scratch/leads-dashboard/briefs/53-review/change.diff`
(`git diff origin/main...HEAD`, screenshots left out). Read the changed files whole where the
diff alone isn't enough. Screenshots of the page are in `.scratch/leads-dashboard/screens/53/`.

This is the **Spec** axis only. A separate review covers coding standards, so don't judge
those.

## The spec

- The ticket: `.scratch/leads-dashboard/briefs/53-review/issue-53.md` (GitHub issue #53, with
  its acceptance criteria).
- Its parent spec: `.scratch/leads-dashboard/briefs/53-review/spec-52.md` (issue #52). The
  ticket covers stories 6–9, 11–17 and 27, and the parts of Implementation Decisions and Testing
  Decisions about the contacts module, the Client contacts table and the config page. The
  Global page, Facade phones from CallSling, the five new Clients and the data step are other
  tickets: don't report them as missing.

Context: the user, Stefan, decides what the app does; Claude decides mechanics underneath
(schema columns, test seams) and states them. Decisions Claude made here: `status` is
`confirmed`/`unconfirmed`; the version is an integer (`v43`) with its date; the copy's as-of is
its newest version over all rows, and a Client shows only that version's rows; contacts in a
field are listed by value; "where to change" is one line linking the Client Contacts page;
`check:migrations` stubs Supabase's default grant to `authenticated` so a forgotten revoke
fails. Judge whether these fit the spec, not whether you'd have chosen them.

## What to report

(a) Requirements the spec asked for that are missing or partial; (b) behaviour in the diff
that wasn't asked for (scope creep); (c) requirements that look implemented but where the
implementation looks wrong. Quote the spec line for each finding. Under 400 words.
