# Issue tracker: GitHub

Tickets live as GitHub issues in `RoyalBullyAgency-RBA/royal-bully-leads` (private). Use the
`gh` CLI for every operation; it infers the repo inside this clone. Moved from local markdown
on 2026-10-17 (Stefan): the old ticket files under `.scratch/*/issues/` and
`.scratch/leads-dashboard/map.md` are frozen, each pointing to its issue. Numbers carried over:
ticket `NN` is issue `#NN`, the leads map is #12, the InterServer API ticket #13.

## Conventions

- **Create**: `gh issue create --title "..." --body-file <file> --label ...`. Use a file or
  heredoc for multi-line bodies.
- **Read**: `gh issue view <n> --comments`. A ticket's decisions are often in its comments, so
  always read them.
- **List and search**: `gh issue list --state all --limit 200 --json number,title,state,labels`.
  `gh issue list` alone shows only 30 open issues; backtracking needs `--state all`, and
  `gh search issues --repo RoyalBullyAgency-RBA/royal-bully-leads "<words>"` covers comments.
- **Comment**: `gh issue comment <n> --body-file <file>`.
- **Labels**: `gh issue edit <n> --add-label ... --remove-label ...`.
- **Close**: `gh issue close <n> --reason completed` (or `"not planned"`, saying why).

## Recording decisions

Stefan uses the tracker to backtrack what he decided, when and why. Every decision goes in a
dated comment on its issue: who decided, what, why, the evidence (a link), and what it
supersedes. Quote Stefan's own words where they settle it. Claude's own implementation calls
are marked as Claude's. Keep the issue body's answer current and link to the latest decision.

Record a decision when Stefan makes it, in that session, before another session can need it.
On 2026-10-17 a sign-up answer given in one session wasn't written down, and the next session
asked it again.

Decisions taken in royal-bully-ops sessions that affect the dashboard are recorded here as a
dated line with a link to the ops record; the ops record's own facts stay there
(`docs/agents/ops-dependencies.md`).

## Research, briefs and evidence

Research findings, source snapshots, briefs and Sol's replies stay as files under
`.scratch/<effort>/research/` and `briefs/`; an issue links to them by GitHub URL, preferably a
commit permalink for evidence that shouldn't change. `.scratch/` stays committed (Stefan,
2026-10-17: "keep it for now").

## Codex (Sol)

Codex runs read-only and cannot read GitHub. Before a Sol brief that needs tickets, export them
to a file in the brief's folder, e.g.
`gh issue view <n> --comments --json number,title,state,labels,body,comments > ticket-<n>.json`,
and say in the brief that it is a snapshot with its date. Sol returns findings; Claude writes
the comments.

## Triage

The five roles map to labels (see `triage-labels.md`). Open or closed is the lifecycle;
triage labels sit beside it.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature
requests; `/triage` reads this flag.)_ GitHub shares one number space across issues and PRs, so
a bare `#42` may be either.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <n> --comments`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is one issue with the tickets as its sub-issues.

- **Map**: an issue labelled `wayfinder:map` (the leads map is #12), holding the Notes /
  Decisions-so-far / Fog body.
- **Child ticket**: a sub-issue of the map: `gh issue create --parent <map> ...`, or
  `gh issue edit <map> --add-sub-issue <child>`. Label `wayfinder:<type>`
  (`research`/`prototype`/`grilling`/`task`).
- **Blocking**: GitHub's native issue dependencies.
  `gh api --method POST repos/RoyalBullyAgency-RBA/royal-bully-leads/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`,
  where the database id is `gh api repos/RoyalBullyAgency-RBA/royal-bully-leads/issues/<n> --jq .id`.
  A ticket is unblocked when every blocker is closed.
- **Frontier**: the map's open sub-issues with no open blocker and no assignee, lowest number
  first:
  `gh api repos/RoyalBullyAgency-RBA/royal-bully-leads/issues/12/sub_issues --jq '.[] | select(.state=="open" and (.assignees|length)==0) | "\(.number) \(.issue_dependencies_summary.blocked_by) \(.title)"'`
  (second column 0 = unblocked). For "what's next", read `.scratch/leads-dashboard/status.md`
  first (`AGENTS.md`, "How work flows"), then this, not whole tickets; open in full only the
  one you recommend.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write. Claude and Codex
  share Stefan's GitHub account, so also comment which agent and session claimed it.
- **Resolve**: comment the answer, update the body's `## Answer`, `gh issue close <n>`, then add
  a pointer (gist + `#n`) to the map's Decisions-so-far.

## Secrets

Issues are on GitHub. Never paste passwords, API keys, tokens, login codes or personal details
into an issue or comment. Point to where they live instead.
