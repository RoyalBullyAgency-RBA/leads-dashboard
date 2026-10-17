<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Royal Bully leads dashboard

An internal app for Royal Bully Agency: every client's leads in one place, as a backup for the
clients, and each client's config (facade email and number, the client's own email and phone, how
leads are routed). Client sites stay separate apps; the direction is that they become front ends
only. Host: Lovable project `d10e05ce` ("Royal Bully Leads"), two-way synced with GitHub
`RoyalBullyAgency-RBA/royal-bully-leads` on `main` (2026-10-15); pushes to `main` reach Lovable.
The architecture is mapped in GitHub issue #12 (`/wayfinder`), with the tickets as its
sub-issues.

## Start here

Everything about the dashboard lives in this repo; start here, not in royal-bully-ops.

- **Where things stand and what's next:** issue #12, then the issue that owns the step
  (`docs/agents/issue-tracker.md`, "Frontier"). What is built: the branches and `src/`.
- **Terms:** `GLOSSARY.md`.
- **Facts owned by royal-bully-ops** (a Client's facade and own contacts, mail hosting, how forms
  send today, system sign-ins): `docs/agents/ops-dependencies.md` says where each lives. Read
  the one the task needs; link it, never copy it. The ops trackers are not this effort's
  roadmap.

## Response-output guidance

**Claude replies** (Stefan, 2026-10-17): for response presentation, read
**Scale replies to the ask**, **Questions serve a decision**, and **One running list
of the user's asks** in the [global Claude instructions](C:/Users/Anon/.claude/CLAUDE.md),
under How I work. The [rollout record](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/claude-response-output/issues/02-roll-out-to-active-projects.md)
records adoption and verification across the active project folders.

## Agent skills

### Portable workflows

The canonical skills live in `.agents/skills/<name>/SKILL.md`. Before using a skill,
read `docs/agents/skill-runtime.md`, then its full `SKILL.md` and required references.
Resolve sibling skills here even if the app has not included them in its picker.
Read only the skills needed for the task.

Treat `/ask-matt`, `$ask-matt`, and "use ask-matt" as the same workflow request when
that text reaches the agent. Apply this mapping to every skill name. `ask-matt`
recommends a route; it does not automatically begin implementation.
The catalog and switching instructions are in `docs/agents/workflows.md`.
Maintain shared instructions here, never in generated app compatibility files.

**`.claude/` and `CLAUDE.md` are generated, and both are gitignored.** Run
`node scripts/export-claude-skills.mjs` after cloning or after changing a skill.

### Issue tracker

GitHub Issues in `RoyalBullyAgency-RBA/royal-bully-leads`, through `gh` (since 2026-10-17; the old
`.scratch/` ticket files are frozen). See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical roles: `needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created as terms and
decisions get settled. See `docs/agents/domain.md`.

## Secrets

The pre-commit hook in `scripts/hooks/` refuses staged lines that look like keys. Enable it per
clone with `git config core.hooksPath scripts/hooks`.
