# Brief: how should this repo relate to its sibling ops repo?

Job: review and recommend. Read-only. Snapshot taken 2026-10-17.

## Setup

Two git repos on one machine, both Royal Bully Agency work:

- `C:\Users\Anon\Code\Work\leads-dashboard` (this workdir): an internal Lovable app, "Royal Bully
  leads", meant to hold every Client's leads and each Client's config. Little is built; most of
  the repo so far is planning. Tickets are GitHub issues #1–#13 (snapshot in
  `sources/issues-2026-10-17.json`; #12 is the map); older ticket files are frozen under
  `.scratch/leads-dashboard/` and `.scratch/interserver-api/`, each pointing to its issue.
- `C:\Users\Anon\Code\Work\royal-bully-ops`: the agency's ops repo. Many efforts (client email
  forwarding, phone numbers, site edits, a resume, dictation, agent rules, retros), tracked as
  local markdown under `.scratch/<effort>/issues/`. The leads dashboard effort started there
  (`.scratch/leads-dashboard/issues/01-leads-dashboard.md`).

They are genuinely linked: the dashboard is meant to capture mail sent to each Client's facade
email, and the facades, forwards and Client contact facts are set up and recorded in ops. Some
leads-dashboard decisions were made in ops sessions and copied into this repo's issues as
comments ("from royal-bully-ops").

## What happened

The user, working in this repo, asked what's next after the dashboard's current prototype.
The agent followed `AGENTS.md` "Start here" (which points at four ops files and the ops
glossary), read the ops trackers, and answered with a list across every ops effort. The user
replied that they wanted only the dashboard unless something else is extremely relevant, and
that most of the data in that answer was outdated. They want to fix this; the two repos are
intertwined.

## Facts to check

- `AGENTS.md` (copy in `sources/`): lines 25–31 and 38 point into ops.
- `GLOSSARY.md` line 5 defers several terms (Client, Facade email, Own email, ...) to the ops
  glossary.
- Mentions of ops per issue (body plus comments): #6: 7, #7: 6, #12: 6, #11: 5, #10: 3,
  #13: 3, #3: 2, #2/#4/#5: 1, #1/#8/#9: 0.
- The user's global rules (`C:\Users\Anon\.claude\CLAUDE.md`) say project facts belong in that
  project's `AGENTS.md`, glossary, `docs/agents/` or `.scratch/`, and memory files aren't used.

Read both repos as needed. Don't assume the agent's earlier answer or the user's remark is
right about which facts are stale; check where you can.

## Questions

1. What is the cause: the pointers, the copied comments, the ops trackers' freshness, how the
   agent read them, or something else? Cite files.
2. What structure keeps an agent working in this repo on current, dashboard-relevant context,
   while the real dependencies on ops (facade setup, Client contact facts, glossary terms) stay
   reachable? Give two or three concrete options with their costs, and recommend one.
3. For the option you recommend: exactly what changes in this repo (`AGENTS.md`, `GLOSSARY.md`,
   the issues, `.scratch/`), and anything in ops. Give proposed wording for any rule text.
4. Which items in this repo's issues look stale or superseded by later records, with evidence?
