# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`
- **Close from a PR**: give every issue its own keyword, `Closes #28, closes #29`. GitHub closes
  only the first issue of `Closes #28, #29` (#33, 2026-10-18).
- **Keep a ticket current as it moves.** When something outside the repo changes a ticket's
  state (a vendor replies, we send them something, a blocker clears), comment on the ticket in
  the same turn, before reporting the work done (#24, 2026-10-19).
- **Close what you settle.** An issue only closes itself when a merged PR says "Closes #N".
  When a session settles one any other way (an email sent, a fix on someone else's side, a
  decision), it closes the issue with a one-line reason before reporting the work done. An
  issue that is open on purpose (parked, on hold) says so and why in its latest comment
  (Stefan, 2026-10-27: four settled issues had sat open).

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## In a cloud session

`gh issue` and `gh pr` fail in a Claude Code cloud session: its GitHub proxy refuses GraphQL.
Every operation above has a REST form through `gh api`; set `R=repos/RoyalBullyAgency-RBA/leads-dashboard`
and write multi-line bodies to a file first (`-F body=@file` reads it).

- **Create**: `gh api $R/issues -f title="..." -F body=@body.md -f 'labels[]=needs-triage'`
- **Read**: `gh api $R/issues/<n> --jq '{number, title, body, labels: [.labels[].name]}'`, then `gh api $R/issues/<n>/comments --jq '[.[].body]'`
- **List**: `gh api --paginate "$R/issues?state=open&labels=<label>" --jq '[.[] | select(.pull_request | not) | {number, title, labels: [.labels[].name]}]'` (the endpoint returns PRs too; the `select` drops them)
- **Sub-issue**: `gh api --method POST $R/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`
- **Comment**: `gh api $R/issues/<n>/comments -F body=@comment.md`
- **Labels**: `gh api $R/issues/<n>/labels -f 'labels[]=<label>'` / `gh api --method DELETE $R/issues/<n>/labels/<label>`
- **Close**: comment first, then `gh api --method PATCH $R/issues/<n> -f state=closed`
- **Claim**: `gh api $R/issues/<n>/assignees -f "assignees[]=$(gh api user --jq .login)"`
- **Open a PR**: `gh api $R/pulls -f title="..." -f head=<branch> -f base=main -F body=@pr.md`
- **Read a PR**: `gh api $R/pulls/<n>`; its diff is `gh api $R/pulls/<n> -H 'Accept: application/vnd.github.diff'`

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## Questions left for Stefan

When a build leaves a question only Stefan can answer (a Client's `flag`, a seeded guess), also
open an issue labelled `needs-info` that names the question and where it shows. Close it with the
answer. A question kept only in the database or the UI gets forgotten.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
