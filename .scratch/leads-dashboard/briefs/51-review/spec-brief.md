# Review: does branch `client-view-leads` implement spec #51?

You are reviewing one axis only: does the change faithfully implement its spec? A separate
review checks coding standards; don't do that here.

## The change

- Repo: the working directory (`leads-dashboard`), branch `client-view-leads`, two commits on top
  of `main`: `ba088dd` (a pure module, a Client's Leads over a period) and `84b21c8` (the Client's
  view laid out on it, and browser tests).
- Diff: `git diff main...HEAD`, also saved at `.scratch/leads-dashboard/briefs/51-review/change.diff`.
- Read the changed files whole where a hunk needs context. The prototype it follows is on branch
  `origin/prototype/client-view` (`src/prototype/client-view/variant-f-contacts.tsx`), for
  reference only.

## The spec

GitHub issue #51, saved verbatim at `.scratch/leads-dashboard/briefs/51-review/spec-51.md`. Its
user stories are numbered 1–52; its Implementation and Testing Decisions are binding unless the
diff gives a reason.

## What to report

(a) requirements the spec asked for that are missing or partial; (b) behaviour in the diff that
wasn't asked for (scope creep); (c) requirements that look implemented but where the
implementation looks wrong. Quote the spec line (or story number) for each finding. Check the
tests too: the spec's Testing Decisions list cases for each seam. Under 400 words.
