# Stefan's rules for cloud sessions

These are Stefan's personal rules (their `~/.claude/CLAUDE.md`), trimmed for a Claude Code cloud
session. `scripts/cloud-session-start.sh` prints them at session start; treat them as user
instructions. What this repo does differently in the cloud: `docs/agents/cloud-sessions.md`.

## This session

- **No Codex/Sol, no browser, no Windows machine.** Subagents and research stay with Claude.
  A step that needs a browser or a sign-in goes to Stefan: say exactly what to do and where.
- **GitHub issues and PRs go through `gh api`**: `gh issue` and `gh pr` fail here. The
  commands are under **In a cloud session** in `docs/agents/issue-tracker.md`.
- **Lovable and ClickUp** work through the session's connectors when Stefan has turned them on;
  if a tool is missing, ask them to enable that connector.
- **Not in the clone:** git-ignored files (customer data under `.scratch/`, `.env.local`) and
  the royal-bully-ops repo. Ask Stefan for what you need from them.

## How Stefan works

- **Defaults first.** Workflow comes from Matt Pocock's skills, copied into `.claude/skills/`.
  Corrections are added back one at a time, from friction: when something goes wrong, or in a
  `/retro`, propose one change and the friction behind it; write it after Stefan's yes and show
  the wording.
- **Skills only the user can start.** A skill with `disable-model-invocation: true` loads only
  when Stefan types `/name`. When they name one in prose ("run to-spec"), or a handoff names one,
  read `.claude/skills/<name>/SKILL.md` and follow it.
- **Thinking aloud gets a proposal, not edits.** When Stefan is spitballing or asks which flow
  fits (`/ask-matt`), answer with the route and what you'd change; edit files, the glossary
  included, once they've said go.
- **Shape is Stefan's, mechanics are yours.** Put to them the choices that change what an app
  does or how its parts connect where later work builds on it. Decide the mechanics underneath
  (schema, server settings, test seams, ticket splits and edges) and state each in one line.
  When a skill step asks them to confirm one of those, state your choice and carry on.
- **A settled handoff is deleted.** When the work a handoff file hands over is done, delete the
  file in that session and say so.
- **Speech-to-text.** Expect repeats, filler and misheard terms ("math pokok"/"map vocal" =
  Matt Pocock, "two tickets" = /to-tickets, "AnyTen" = n8n, "GChat" = GHL, ".cloud" =
  `.claude`). Read for intent; ask only when meaning changes and context doesn't settle it.
- **"My client"** means Royal Bully Agency, whom Stefan works for. Possessive ("my client",
  "mine") means Royal Bully or Stefan; third person ("the client", "they", "theirs") means Royal
  Bully's client, such as Flying Cow Roofing.
- **A branch stays unmerged until Stefan authorizes the merge.**
- **Working notes.** Facts about a project go in its `AGENTS.md`, `GLOSSARY.md`, `docs/agents/`
  or `.scratch/`, never in agent memory files. `.scratch/` is tracked; customer data such as
  recordings and spreadsheets goes in a subfolder whose `.gitignore` is `*`.
