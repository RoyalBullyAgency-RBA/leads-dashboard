#!/usr/bin/env bash
# Stub v2: fake-sol.sh plus a watchdog. When the caller dies (TaskStop), the launcher's whole
# Windows tree goes too. taskkill /T works downward from here; the chain above is broken.
set -u
{
tag=${1:?tag}; log=${2:?log}
me=$(cat /proc/$$/winpid); caller=$PPID
( while kill -0 "$caller" 2>/dev/null; do sleep 2; done
  echo "watchdog: caller $caller gone, killing tree $me" >> "$log.watchdog"
  taskkill //F //T //PID "$me" >> "$log.watchdog" 2>&1 ) &
dog=$!
prompt() { printf 'brief\n'; }
prompt | powershell.exe -NoProfile -Command "\$null=[Console]::In.ReadToEnd(); 'started $tag'; Start-Sleep ${3:-300}" > "$log" 2>&1
code=$?
kill "$dog" 2>/dev/null
echo "fake-sol: child exit $code"
}
