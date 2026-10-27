#!/usr/bin/env bash
# Tests for rb-ssh.sh, run against a live server with throwaway lock names (zz-test-*) and
# commands that only echo and sleep. The one real lock touched is server.lock, for a few seconds.
#   scripts/rb-ssh.test.sh [rb-server|rb-dedi]
# Run it after changing rb-ssh.sh. Exit 0 means every case passed.
set -u
host=${1:-rb-server}; w="$(dirname "$0")/rb-ssh.sh"; fails=0; tmp=$(mktemp -d)
ok() { echo "PASS $1"; }; bad() { echo "FAIL $1"; fails=$((fails + 1)); }
# job <lock> <seconds>: prints the server's start and end times (epoch seconds).
job() { echo "echo start \$(date +%s.%N); sleep $2; echo end \$(date +%s.%N)" | "$w" "$host" "$1"; }
field() { awk -v k="$1" '$1==k {print $2}' "$2"; }
before() { awk -v a="$1" -v b="$2" 'BEGIN {exit !(a <= b)}'; }

# 1. Same account: the second job starts only after the first ends.
job zz-test-a 4 > "$tmp/1a" 2>&1 & sleep 1.5; job zz-test-a 0 > "$tmp/1b" 2>&1; wait
before "$(field end "$tmp/1a")" "$(field start "$tmp/1b")" && grep -q 'waiting up to 15 min' "$tmp/1b" \
  && ok "same account takes turns" || bad "same account takes turns"

# 2. Different accounts: the second job starts while the first is still running.
job zz-test-a 4 > "$tmp/2a" 2>&1 & sleep 1.5; job zz-test-b 0 > "$tmp/2b" 2>&1; wait
before "$(field start "$tmp/2b")" "$(field end "$tmp/2a")" && ! grep -q waiting "$tmp/2b" \
  && ok "different accounts run together" || bad "different accounts run together"

# 3. A server job waits for an account job, and an account job waits for a server job.
job zz-test-a 4 > "$tmp/3a" 2>&1 & sleep 1.5; job server 0 > "$tmp/3b" 2>&1; wait
job server 4 > "$tmp/3c" 2>&1 & sleep 1.5; job zz-test-b 0 > "$tmp/3d" 2>&1; wait
before "$(field end "$tmp/3a")" "$(field start "$tmp/3b")" \
  && before "$(field end "$tmp/3c")" "$(field start "$tmp/3d")" \
  && ok "server and account jobs exclude each other" || bad "server and account jobs exclude each other"

# 4. A failure inside a pipeline stops the job with a failing exit code.
out=$(echo 'false | cat; echo SHOULD-NOT-RUN' | "$w" "$host" zz-test-a 2>&1); code=$?
[ $code -ne 0 ] && [[ $out != *SHOULD-NOT-RUN* ]] && ok "pipeline failure stops the job (exit $code)" \
  || bad "pipeline failure stops the job (exit $code: $out)"

# 5. The lock is free right after a failed job, and a process the job leaves running
#    (like a restarted service) doesn't keep it held.
echo 'setsid sleep 15.731 > /dev/null 2>&1 < /dev/null & false' | "$w" "$host" zz-test-a > /dev/null 2>&1
out=$(echo 'echo got-it' | "$w" "$host" zz-test-a 2>&1)
[[ $out == got-it ]] && ok "lock released after failure, not held by a leftover process" \
  || bad "lock released after failure, not held by a leftover process ($out)"

ssh "$host" 'pkill -x -f "sleep 15.731"; rm -f /root/agent-locks/zz-test-*.lock'
rm -rf "$tmp"
[ $fails -eq 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
