#!/usr/bin/env bash
# Stand-in for codex-sol.sh: same shape (braced body, prompt piped into a native exe, log redirect).
set -u
{
tag=${1:?tag}; log=${2:?log}
prompt() { printf 'brief\n'; }
prompt | powershell.exe -NoProfile -Command "\$null=[Console]::In.ReadToEnd(); 'started $tag'; Start-Sleep 300" > "$log" 2>&1
code=$?
echo "fake-sol: child exit $code"
}
