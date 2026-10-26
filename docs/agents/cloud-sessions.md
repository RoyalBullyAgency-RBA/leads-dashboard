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
| Claude briefs Sol to review before a merge | The PR is labelled `needs-sol-review`; a script on Stefan's PC has Sol review it, posts the review, labels it `sol-reviewed` and messages the session (**Sol review loop** below) | Sol only runs on Stefan's PC |

The hook is `scripts/cloud-session-start.sh`, wired in `.claude/settings.json`. It exits at once
unless `CLAUDE_CODE_REMOTE=true`, so local sessions are untouched. Locally every Matt skill is
listed twice (plugin `mattpocock-skills:<name>` and project `<name>`); the text is the same.

## Keeping it current

- **Plugin update**: recopy the listed skill folders from
  `~/.claude/plugins/cache/claude-plugins-official/mattpocock-skills/<version>/` over
  `.claude/skills/` and change the version in the table.
- **Global rule change**: when Stefan changes a rule in `~/.claude/CLAUDE.md` that applies in
  the cloud, change `.claude/cloud/user-rules.md` in the same turn.

## What a cloud session can't reach

- **Git-ignored files**: customer data under `.scratch/**` (folders whose `.gitignore` is `*`,
  e.g. the 1.7 GB CallSling history), `.env.local`, Sol's `*.log` files.
- **royal-bully-ops**: not in the clone. A session with two repos would have it, but then no
  repo's hooks run, so start this repo alone and ask Stefan for royal-bully-ops facts.
- **Sol/Codex and any browser**: Sol's reviews arrive through the PR (below); other work Sol
  would do goes to subagents, and browser steps go to Stefan.

## Sol review loop

Set up 2026-10-23, so Sol reviews every PR while cloud sessions do the building (Stefan: Sol is
the reviewer no matter what). The session's side is under **Review** in
`.claude/cloud/user-rules.md`. Stefan's side is `~/sol-pr-review.py`, outside this repo:

- It polls every 2 minutes for open PRs labelled `needs-sol-review`. It checks out the PR's head
  in a worktree and briefs Sol (read-only) with the diff, the PR body, the issues it closes and the
  PR's comments, then posts Sol's reply as a `## Sol review N` comment ending in `VERDICT: clean`
  or `blocking`.
- It swaps the label to `sol-reviewed` and messages the session with `claude -p "…" --cloud
  <session id>`, taken from the `claude.ai/code/session_…` link at the end of the PR body.
- Two fix rounds: blocking reviews 1 and 2 go back to the session to fix; a blocking review 3
  tells it to stop and ask Stefan. Stefan gets a toast then, on a clean review, and on a failed
  one. A failed review leaves a "Sol review failed" comment and no label; adding
  `needs-sol-review` again retries.
- When Sol's plan is out of usage, nothing is posted and the label stays, so the PR stays queued
  (Stefan, 2026-10-26). Stefan gets one toast naming when Sol is back, and no Sol run starts until
  10 minutes after that reset. A session waiting on a review just waits; it doesn't retry.
- It runs only while the PC is on and awake. It spends no Claude usage: Sol runs on the
  ChatGPT plan, and the session does its fixes on the cloud credit.

## One-time setup on Stefan's side

- claude.ai/code connected to GitHub with access to `RoyalBullyAgency-RBA/leads-dashboard`
  (the Claude GitHub App on the org, or `/web-setup` from a local terminal).
- An environment with **Trusted** network access (the default), which lets `npm install` reach
  the registry.
- The Lovable and ClickUp connectors turned on for the session, for the live database and
  Royal Bully's ClickUp.
