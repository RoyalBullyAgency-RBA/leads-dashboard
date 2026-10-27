#!/usr/bin/env bash
# Run a change on a Royal Bully WHM server as root, holding locks so parallel jobs take turns.
#   scripts/rb-ssh.sh <rb-server|rb-dedi> <lock> < commands.sh
#   echo 'whmapi1 ...' | scripts/rb-ssh.sh rb-server royalbully
# <lock> is the cPanel user the change touches, or "server" for anything every account shares
# (Apache, AutoSSL settings, packages, the firewall). Account jobs hold the server lock shared and
# their account's lock exclusively, so jobs on different accounts run together; a "server" job
# holds the server lock exclusively, so it waits for every account job and they wait for it.
# Locks are taken server lock first, then the account's, always in that order.
# Commands come on stdin and run in one bash with -e and pipefail, so the first failing command
# (a failure inside a pipeline included) stops the rest; the exit code is the commands' own.
# They run without the lock files open, so a service they restart can't keep a lock held.
# Reads don't need this: use `ssh rb-server '<command>'` directly. Host aliases live in
# ~/.ssh/config. The locks are files under /root/agent-locks on the server, so they hold across
# sessions, agents and repos, and any other copy of this script takes turns with this one.
# Copied from royal-bully-ops on 2026-10-28.
# Tests: scripts/rb-ssh.test.sh.
set -u
host=${1:?usage: rb-ssh.sh <rb-server|rb-dedi> <lock> < commands}
lock=${2:?usage: rb-ssh.sh <rb-server|rb-dedi> <lock> < commands}
case $host in rb-server|rb-dedi) ;; *) echo "rb-ssh: unknown host $host" >&2; exit 64 ;; esac
[[ $lock =~ ^[a-z0-9_-]+$ ]] || { echo "rb-ssh: lock must be a cPanel user or 'server'" >&2; exit 64; }
# take <fd> <file> <flock mode>: lock now if free, else say so once and wait up to 15 minutes.
take='take() { eval "exec $1>$2" || exit 75; flock -n $3 $1 && return
  echo "rb-ssh: $2 is held by another job; waiting up to 15 min" >&2
  flock -w 900 $3 $1 || { echo "rb-ssh: gave up waiting for $2" >&2; exit 75; }; }'
if [ "$lock" = server ]; then locks='take 8 server.lock -x'
else locks="take 8 server.lock -s; take 9 $lock.lock -x"; fi
ssh "$host" "$take
mkdir -p /root/agent-locks && cd /root/agent-locks || exit 75
$locks
cd /root && bash -e -o pipefail -s 8>&- 9>&-"
