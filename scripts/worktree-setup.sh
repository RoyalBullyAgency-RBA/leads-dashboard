#!/usr/bin/env bash
# Prepares a git worktree of this repo (e.g. a parallel builder's, under .claude/worktrees/) to run
# the checks: links the main checkout's node_modules instead of installing, copies the gitignored
# .env, and enables the repo's hooks. Run from inside the worktree. Give each worktree its own
# E2E_PORT for the browser tests, or two runs reuse one dev server. When done, stop that worktree's
# dev server before removing it: a running one keeps the folder locked on Windows.
#   bash scripts/worktree-setup.sh
set -eu
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
here=$(git rev-parse --show-toplevel)
if [ "$main" = "$here" ]; then echo "worktree-setup: this is the main checkout; nothing to do" >&2; exit 1; fi

if [ ! -e node_modules ]; then
  if command -v cygpath >/dev/null; then
    # MSYS_NO_PATHCONV stops Git Bash rewriting the /J switch as a path.
    MSYS_NO_PATHCONV=1 cmd /c mklink /J node_modules "$(cygpath -w "$main/node_modules")" >/dev/null
  else
    ln -s "$main/node_modules" node_modules
  fi
fi
[ -f .env ] || cp "$main/.env" .env
git config core.hooksPath scripts/hooks
echo "worktree-setup: ready ($here). Pick an E2E_PORT other than 5318 for npm run test:e2e."
