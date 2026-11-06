# Cloud sessions

A Claude Code cloud session (claude.ai/code, the Claude app, `claude --cloud`) works on a fresh
clone of this repo from GitHub. It reads what is committed and nothing from Stefan's machine:
no `~/.claude/` (rules, settings, plugins, hooks), no git-ignored files. Set up 2026-10-22 so
work can carry on in the cloud when local usage runs out.

## Where the cloud differs from the defaults

Each row is a workaround; change the row when its cause changes.

| Default locally | Cloud workaround | Why |
| :- | :- | :- |
| Matt Pocock's skills come from the `mattpocock-skills` plugin | Copies of plugin **1.3.1** in `.claude/skills/` (the folders its `.claude-plugin/plugin.json` lists) | A cloud session installs no plugins, not even ones a repo enables |
| Stefan's rules are in `~/.claude/CLAUDE.md` | A trimmed copy in `.claude/cloud/user-rules.md`, printed into context by the SessionStart hook | User files stay on the machine |
| `.claude/` was ignored whole | Only its local parts are ignored (`.gitignore`) | The skills, hook and rules must be committed to reach the clone |
| `npm install` by hand | The SessionStart hook runs `npm install` (skipped while `package.json` is unchanged) | Fresh clone each session; bun breaks behind the cloud's proxy |
| `git config core.hooksPath scripts/hooks` once per clone | The hook sets it | Keeps the pre-commit secrets check on |
| `gh issue` / `gh pr` | `gh api`, listed under **In a cloud session** in `issue-tracker.md` | The cloud's GitHub proxy refuses GraphQL |
| `npm run test:e2e` uses Playwright's own Chromium on `localhost` | `playwright.config.ts` points at the newest Chromium under `/opt/pw-browsers` and binds the dev server to 127.0.0.1 (#70) | The container has another Chromium build, can't download one, and has no IPv6 |
| The review script messages a local session by forking it (the PR body's `Claude session:` line) | It messages the cloud session through the PR body's `claude.ai/code/session_…` link (**Sol review loop** below) | The session isn't on Stefan's PC |

The hook is `scripts/cloud-session-start.sh`, wired in `.claude/settings.json`. It exits at once
unless `CLAUDE_CODE_REMOTE=true`, so local sessions are untouched. Locally every Matt skill is
listed twice (plugin `mattpocock-skills:<name>` and project `<name>`); the text is the same.

## Keeping it current

- **Plugin update**: recopy the listed skill folders from
  `~/.claude/plugins/cache/claude-plugins-official/mattpocock-skills/<version>/` over
  `.claude/skills/` and change the version in the table. Keep the `pr` template's **Tested**
  and **Undo** prompts, which are this repo's own (#142).
- **Global rule change**: when Stefan changes a rule in `~/.claude/CLAUDE.md` that applies in
  the cloud, change `.claude/cloud/user-rules.md` in the same turn.

## What a cloud session can't reach

- **Git-ignored files**: customer data under `.scratch/**` (folders whose `.gitignore` is `*`,
  e.g. the 1.7 GB CallSling history), `.env.local`, Sol's `*.log` files.
- **Sol/Codex and any browser**: Sol's reviews arrive through the PR (below); other work Sol
  would do goes to subagents, and browser steps go to Stefan.

## Sol review loop

Cloud PRs go through the same loop as every PR: `docs/agents/review-loop.md`. The session's
side is under **Review** in `.claude/cloud/user-rules.md`. What differs in the cloud:

- The script on Stefan's PC messages the session with `claude -p "…" --cloud <session id>`,
  taken from the `claude.ai/code/session_…` link at the end of the PR body. That link wins
  over a `Claude session:` line.
- Its messages give every command in `gh api` form, since `gh pr` fails here.
- No message means Stefan's PC is off or asleep, or the script isn't running: the PR waits, and
  so does the session. It doesn't retry.
- Sol runs on the ChatGPT plan and the session fixes on the cloud credit, so the loop spends no
  Claude usage on Stefan's PC.

## One-time setup on Stefan's side

- claude.ai/code connected to GitHub with access to `RoyalBullyAgency-RBA/leads-dashboard`
  (the Claude GitHub App on the org, or `/web-setup` from a local terminal).
- An environment with **Trusted** network access (the default), which lets `npm install` reach
  the registry.
- The Lovable and ClickUp connectors turned on for the session, for the live database and
  Royal Bully's ClickUp.
