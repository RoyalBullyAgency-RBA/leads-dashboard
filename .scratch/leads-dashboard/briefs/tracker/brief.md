# Brief: where should this repo's tickets live?

You are advising on one decision. Give your own recommendation with reasons; no one's
preference is stated here on purpose.

## The repo

`leads-dashboard/` (working directory `C:/Users/Anon/Code/Work`; this repo is
`leads-dashboard/`). An internal app for Royal Bully Agency, at the architecture-mapping stage:
nothing is built yet. Hosted on Lovable, which two-way syncs the GitHub repo
`RoyalBullyAgency-RBA/royal-bully-leads` (private) on `main`; every push to `main` reaches
Lovable. Read `leads-dashboard/AGENTS.md` and `leads-dashboard/docs/agents/issue-tracker.md`.

One person works on it (the user, Stefan), with Claude Code as the main agent and you (Codex)
as reviewer and worker. Stefan says the tracker's purpose for him is backtracking: finding
later what he decided, when and why.

## How tickets work today

- Local markdown, committed: `leads-dashboard/.scratch/leads-dashboard/map.md` (a wayfinder
  map) and `issues/01-…md` to `11-…md`, each with `Status:`, `Type:` and `Blocked by:` header
  lines and `## Answer` / `## Comments` sections appended over time. 33 tracked files, 460 KB,
  including `research/` findings and `briefs/` (your past briefs, replies and run logs).
- The "what's next" query is a grep over the header lines.
- The sibling repo `royal-bully-ops/` uses the same local scheme (`.scratch/`, ~50 tickets) and
  links into this repo's tickets by relative path (e.g.
  `royal-bully-ops/.scratch/site-contacts-and-forms/issues/01-…md` links to this repo's ticket 06).
- The GitHub repo has issues enabled, 0 issues and 0 PRs, and only GitHub's default labels.
- Claude Code can read and write GitHub issues with `gh`. Your Codex runs are read-only and
  can't write to GitHub; you currently read tickets as files in the working tree.
- Session transcripts on this machine are deleted after 30 days by default, and an earlier
  batch was lost that way; `.scratch/` content that isn't committed exists only on this disk.

## Precedent in the same organisation

Another Lovable project, Valhalla (`dial-pro-suite`), moved 73 tickets from `.scratch/` to
GitHub Issues and froze `.scratch/` as a local archive. Its two ADRs are in
`leads-dashboard/.scratch/leads-dashboard/briefs/tracker/sources/`. The GitHub tracker
template the skills ship with is there too (`issue-tracker-github.md`).

## Options on the table (add others if better)

A. Keep local markdown in `.scratch/`, committed, as now.
B. Move tickets to GitHub Issues; gitignore `.scratch/` and keep it as a local archive.
C. Move tickets to GitHub Issues but keep `.scratch/` committed for research and briefs.

## What to answer

1. Your recommendation among A/B/C (or another), for this repo at this stage and once building
   starts, with the deciding reasons. Weigh backtracking decisions, one-person use, the agents'
   access (Claude via `gh`; you read-only), the cross-repo links, durability of research files,
   and Lovable's view of the tree.
2. If GitHub Issues: the common conventions for the move: keeping the old numbers (01–11 →
   #1–#11 is possible since the repo has no issues or PRs), where the map goes, how `Status`,
   `Type` and `Blocked by` map to labels or GitHub's native features (sub-issues, issue
   dependencies), where research findings go, and what `docs/agents/issue-tracker.md` must say.
   Cite GitHub docs for any native feature you rely on.
3. Risks or costs a one-person team would regret, and anything in the files that contradicts
   the facts above.
