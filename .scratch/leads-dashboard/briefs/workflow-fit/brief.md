# Brief: what working process fits this project now?

Snapshot date: 2026-10-17. The GitHub issue exports in this folder (`issues-list.json`,
`ticket-12.json`, `ticket-14.json`) are snapshots, because Codex can't read GitHub.

## The person and the roles

Stefan works for Royal Bully Agency, a small marketing agency.

- **Stefan owns scope** (what's worth building) and **behaviour** (what a user of the app sees
  and does, in what order). He does not read or review code.
- **Claude** (a coding agent) owns implementation and presentation.
- **Codex** (you) reviews.

Stefan often dictates by speech-to-text. His global rule is that he decides behaviour by trying
a quick prototype, not by answering written questions. His target for the first usable slice is
Monday 2026-10-19.

## The project

`leads-dashboard` (this repo, the working directory) is an internal app. It collects every Royal
Bully client's leads (form fills, emails, CallSling calls and texts) in one place, along with
each client's config. It is hosted on Lovable (TanStack Start with Lovable Cloud) and two-way
synced with GitHub `main`.

Nothing real is built yet. There is an empty scaffold, plus an accepted UI prototype on the
branch `prototype/first-pages`.

## The process in use today

- **Matt Pocock's skills** live in `.agents/skills/`, with the catalog in
  `docs/agents/workflows.md`. The main flow is
  `grill-with-docs -> to-spec -> to-tickets -> implement (tdd + code-review) -> retro`.
- **`wayfinder`** charted the effort as a GitHub "map" issue (#12) with 11 sub-issues (#1–#11).
  Research files are under `.scratch/leads-dashboard/research/`, briefs under `briefs/`, and
  decisions are recorded as dated comments on issues (`docs/agents/issue-tracker.md`).
- **A Claude-made web page** (an artifact) called "Leads Dashboard Roadmap" summarises the
  roadmap for Stefan. Its source is `pages/overview.html`, if present.
- **In a sister repo (royal-bully-ops),** agents keep one status page per effort current.
  "Client Contacts" has one row per client, a strip of squares per step (done, partly or
  missing), the next step and who owns it, and sources on click.

What happened today:

- A prototype was accepted.
- `/to-spec` produced #14, a spec for the first build slice.
- The next prescribed step is `/to-tickets`, which splits #14 into dependency-linked GitHub
  issues. After that comes `/implement` for each ticket, clearing the session between tickets.

Each new agent session starts cold. It finds its context through `AGENTS.md`, the glossary,
the issues and `.scratch/`.

## Question

For this person, this project and this stage, what process fits best? Specifically:

1. Which of the current steps and artifacts earn their cost here, and which don't? Judge
   `to-tickets` for #14 concretely.
2. Where should "where things stand" live, so that:
   - Stefan can see it at a glance and act on what needs him, and
   - a fresh agent session is pointed at the right code, decisions and next step without
     re-deriving them?

   One surface or two?
3. What in the codebase's own structure, and in the in-repo docs, makes a fresh session land in
   the right place, as opposed to relying on tickets?
4. What would be lost by simplifying, and how would you guard against that?

Base your answer on the repo and the snapshots, and cite files. Give a recommendation, not a
survey.
