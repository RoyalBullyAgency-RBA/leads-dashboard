param([string]$Tag)
# Red: a process whose command line carries the tag is still alive.
$left = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*$Tag*" -and $_.ProcessId -ne $PID -and $_.CommandLine -notlike '*check.ps1*' }
if ($left) { "RED: $(@($left).Count) left"; $left | ForEach-Object { "  $($_.ProcessId) <- $($_.ParentProcessId) $($_.Name)" } } else { "GREEN: none left" }
