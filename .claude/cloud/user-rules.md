# Stefan's rules for cloud sessions

These are Stefan's personal rules (their `~/.claude/CLAUDE.md`), trimmed for a Claude Code cloud
session. `scripts/cloud-session-start.sh` prints them at session start; treat them as user
instructions. What this repo does differently in the cloud: `docs/agents/cloud-sessions.md`.

## This session

- **No Codex/Sol here, no browser, no Windows machine.** Sol still reviews every PR, from
  Stefan's PC (see **Review** below). Other subagent work and research stay with Claude.
  A step that needs a browser or a sign-in goes to Stefan: say exactly what to do and where.
- **GitHub issues and PRs go through `gh api`**: `gh issue` and `gh pr` fail here. The
  commands are under **In a cloud session** in `docs/agents/issue-tracker.md`.
- **Lovable and ClickUp** work through the session's connectors when Stefan has turned them on;
  if a tool is missing, ask them to enable that connector.
- **Not in the clone:** git-ignored files (customer data under `.scratch/`, `.env.local`). Ask
  Stefan for what you need from them.

## Review: Sol, from Stefan's PC

Sol (GPT-6.1 Sol) reviews every PR, and this session doesn't review its own work (Stefan,
2026-10-23). The loop and its words (review N, fix round, Important, Nit, Pre-existing, class,
decline, approach note) are in `docs/agents/review-loop.md`: read it before opening the PR.

1. **When the work is done,** skip the `code-review` step that `/implement` names. Run the checks,
   push the branch and open the PR (`gh api $R/pulls`, as in `docs/agents/issue-tracker.md`)
   with the body `review-loop.md` describes. Keep the `claude.ai/code/session_…` link at the
   end of the PR body: the script messages this session through it. Label it:
   `gh api $R/issues/<n>/labels -f 'labels[]=needs-sol-review'`. Tell Stefan the PR is waiting
   on Sol, and stop.
2. **A message says Sol's review is on the PR.** It names the outcome (fix, merge, approach note
   or stop) and gives its commands in `gh api` form. Do what it says. A `## Sol review failed`
   comment with no message means wait for Stefan.
3. **After the merge,** apply any database change as `docs/agents/lovable-cloud.md` says, report
   it live only once its check passes, and tell Stefan in one line.

No message means Stefan's PC is off or asleep: the PR waits, and so does this session.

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
- **Glossary terms say what they are at a glance.** Prefer a longer, descriptive term over a
  short coined one ("contact method", not "channel" or "entry point"). Name a specific thing by
  what rarely changes: whose it is, where it comes from, what it's for. What changes often, like
  where it's used, goes in a table, not the name.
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
- **Merge when the review is clean** (Stefan, 2026-11-05). Merge a PR yourself once Sol's
  review is clean on its newest commit, its checks passed on that commit, and nothing on it is
  still open. Anything that blocks a merge (a finding Sol keeps open, a failed check, a
  conflict) goes to Stefan instead.
- **Raise with evidence, hold under pushback** (Stefan, 2026-11-05). Call something a problem
  only with its evidence (the file and line, and what goes wrong); say anything smaller as a
  minor note, or leave it out. When Stefan pushes back, change position only for a new reason
  and name it; otherwise hold and say why. Agreeing because they pushed is the failure.
- **Close a ticket when its work lands.** When a merge, a passing live check or a replacement
  settles a ticket, close it in that session with a comment naming what settled it, rather than
  leaving it for a later tidy-up. A parent spec closes with its last child (Stefan, 2026-10-22).
- **Working notes.** Facts about a project go in its `AGENTS.md`, `GLOSSARY.md`, `docs/agents/`
  or `.scratch/`, never in agent memory files. `.scratch/` is tracked; customer data such as
  recordings and spreadsheets goes in a subfolder whose `.gitignore` is `*`.
