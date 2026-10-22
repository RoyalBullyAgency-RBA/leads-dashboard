#!/bin/bash
# SessionStart hook (.claude/settings.json). Cloud sessions only: a local session exits here.
# Prints Stefan's cloud rules into the session's context, turns on the pre-commit secrets
# hook, and installs dependencies. See docs/agents/cloud-sessions.md.

if [ "$CLAUDE_CODE_REMOTE" != "true" ]; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR" || exit 0

git config core.hooksPath scripts/hooks

# npm, not bun: bun breaks behind the cloud's security proxy. Skipped while package.json and
# this script are unchanged since the last good install.
hashes=node_modules/.cloud-install.sha256
log=/tmp/cloud-npm-install.log
if sha256sum --check --status "$hashes" 2>/dev/null; then
  install="dependencies already installed"
else
  rm -f "$hashes"
  if npm install --no-audit --no-fund >"$log" 2>&1; then
    sha256sum scripts/cloud-session-start.sh package.json >"$hashes" || rm -f "$hashes"
    install="npm install done"
  else
    install="npm install FAILED, log in $log"
  fi
fi

cat .claude/cloud/user-rules.md
echo
echo "Cloud session setup (scripts/cloud-session-start.sh): $install; pre-commit secrets hook on."
exit 0
