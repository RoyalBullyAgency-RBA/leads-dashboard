# Matt Pocock workflows across coding agents

The workflows previously stored in `.claude/skills/` now live in
`.agents/skills/`. `AGENTS.md` is the shared repository entry point. Workflow
instructions, references, helper scripts, and existing OpenAI picker metadata
were retained; host-specific invocation and tool wording were adapted.

## Start here

In any agent that can read this checkout, say:

> Read AGENTS.md and use ask-matt to help me choose the flow for this task: ...

In Codex, use `$ask-matt` or the skill picker. If the current session has a stale
skill list, start a fresh session in this branch. `/ask-matt` works only when the
host accepts that slash command or passes it through as prompt text.

`ask-matt` recommends the next phase. The familiar main flow is:

`grill-with-docs -> to-spec -> to-tickets -> implement (tdd + code-review) -> retro`

Small work can go from grilling to implement. Prototyping uses handoff in both
directions. The router retains the full decision tree and phase-boundary guide.

## Catalog

| Skill | Purpose |
| --- | --- |
| ask-matt | Choose the appropriate skill and flow |
| grill-with-docs | Interview with durable domain documentation |
| grill-me | Stateless interview |
| grilling | Shared interview primitive |
| wayfinder | Resolve decisions across a large uncertain effort |
| prototype | Explore a question with throwaway code |
| to-spec | Turn decisions into a specification |
| to-tickets | Split a specification into dependency-linked tickets |
| implement | Build, test, review, commit, and close the trace |
| tdd | Red-green slices at agreed seams |
| code-review | Separate Standards and Spec review axes |
| retro | Suggest changes to the agent's environment after a session |
| triage | Prepare incoming issues for work |
| diagnosing-bugs | Establish a failing feedback loop and regression test |
| improve-codebase-architecture | Find opportunities to deepen modules |
| codebase-design | Shared deep-module design vocabulary |
| domain-modeling | Domain terms, invariants, and decisions |
| handoff | Transfer context across agents, directories, or people |
| research | Primary-source research and a cited artifact |
| to-questionnaire | Prepare questions for another person |
| wizard | Guide steps requiring human participation |
| wait-what | Re-explain a message using shared vocabulary |
| teach | Stateful learning across sessions |
| writing-for-agents | Write documents and skills agents consume |
| setup-matt-pocock-skills | Configure tracker, labels, and domain docs |
| git-guardrails | Configure Git safeguards for the current host |
| setup-pre-commit | Configure pre-commit checks |
| scaffold-exercises | Scaffold teaching exercises |
| migrate-to-shoehorn | Preserve the existing Shoehorn migration workflow |

Each name maps to `.agents/skills/<name>/SKILL.md`. The original
`git-guardrails-claude-code` was renamed `git-guardrails`; its original hook recipe
and unchanged shell helper are retained as optional resources inside that skill.

## Upstream sync

This folder copied its skills from `vapi-n8n-ghl` at `56b3092` on 2026-10-09: the state after that
repo synced upstream and before it adapted the skills to test by replaying call reports.
So the history below is that repo's.

The skills track `mattpocock/skills`. The last sync, on 2026-10-07, merged upstream
`6fd9479` (2026-10-06, release 1.3.1 plus later fixes) into the local copies. The base
was `9c9f36c` (2026-08-17), which crm-frontend copied. It was a three-way merge, so the
local adaptations survived: `metadata.invocation: explicit` rather than
`disable-model-invocation`, "load and follow the skill" rather than upstream's "call
the Skill tool with", and `AGENTS.md` as the only hand-edited entry point.

What the sync changed:

- `CONTEXT.md` became `GLOSSARY.md`, and `CONTEXT-MAP.md` became `GLOSSARY-MAP.md`. The
  skills only look for the new names.
- `retro` was added at the end of the main flow.
- `resolving-merge-conflicts` was removed upstream, and here too.
- Upstream removed em-dashes from all skill prose.

Left out on purpose:

- **`implement-spec`** runs parallel implementer subagents on an integration
  branch, and **`pr`** writes pull request bodies. Neither was copied; `ask-matt`'s routes
  to them were removed. Take them from upstream if an errand ever needs them.
- Upstream's `in-progress/` skills (chief-of-staff, claude-handoff, loop-me and
  others) are experimental and weren't copied.

To sync again, fetch upstream, take `6fd9479` as the base and upstream `HEAD` as
theirs, and merge each file with `git merge-file`, normalizing line endings to LF
first. Then re-apply the conventions above to any conflicted hunk.

## Returning to Claude Code

Shared workflows need no Claude-specific files. For Claude's native discovery and
slash menu, generate local adapters from the canonical sources:

```sh
node scripts/export-claude-skills.mjs
```

This produces gitignored `CLAUDE.md` and `.claude/skills/<name>/SKILL.md` wrappers.
They point to the canonical instructions and translate explicit-invocation metadata.
No workflow is duplicated and no hooks or global settings are installed. Rerun
after adding skills or changing their descriptions/invocation policies. The script
refuses to overwrite unmarked existing files or traverse linked target paths.
It does not remove stale wrappers after renaming/removing a skill; review those
generated files manually. Never edit wrappers as the source of a workflow change.

You can also explicitly ask Claude to read `AGENTS.md` and a canonical skill
without generating adapters; native slash-menu discovery is then not promised.

## What is and is not portable

The process, checks, references, and durable artifacts are shared. Host-specific
menus, permissions, Git hook enforcement, background agents, and context controls
are not identical. `skill-runtime.md` specifies honest fallbacks. Model behavior
can vary even with the same instructions; no exact behavioral equivalence is claimed.

Keep editing `AGENTS.md`, `.agents/skills/`, and `docs/agents/`. Issues live as
committed markdown under `.scratch/` — see `issue-tracker.md`.

Codex's documented discovery path and invocation syntax:
[Build skills](https://learn.chatgpt.com/docs/build-skills).

## Maintenance checks

This repo has no `package.json`, so crm-frontend's `check-agent-skills.mjs` validator
(which needs `js-yaml`) was left out. After editing or adding skills, rerun the export
and read any error it prints.
