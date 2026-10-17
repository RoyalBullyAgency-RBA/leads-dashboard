# Claude's view, written 2026-10-17 before reading Sol's reply

Recommendation: B, move tickets to GitHub Issues and gitignore `.scratch/` as a local archive,
with two conditions.

- Backtracking works either way: `.scratch/` is committed, so `git log -p` on a ticket already
  shows every change and its date. What GitHub adds is a per-ticket timeline readable in a
  browser, and links from commits and PRs (`#7`, `Closes #7`), which start to matter when
  building starts, right after the map.
- Condition 1: research findings that tickets cite go into those issues as comments, because a
  gitignored `.scratch/` lives only on this disk. Sol's briefs, replies and logs can stay local.
- Condition 2: keep numbers (01–11 → #1–#11, map #12), one provenance line per issue body, and
  rewrite the one ops link to 06 as a URL. `Status:` → the five triage labels plus
  resolved = closed; `Type:` → `type:research` etc.; `Blocked by:` → GitHub issue dependencies
  if available, else a "Blocked by #n" line.
- Cost: Sol can't read GitHub, so each Sol brief needs a `gh issue list/view --json` export;
  the "what's next" grep becomes a `gh` query.
