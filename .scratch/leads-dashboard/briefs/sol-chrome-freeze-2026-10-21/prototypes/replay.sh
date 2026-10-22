#!/usr/bin/env bash
# Replay test for a Sol listener. Feeds the 21 Oct rollout into a fake sessions dir at 1/SPEED of
# real time, with a fake reply.md.log and run.out, and runs the listener against them.
#   replay.sh <scenario> <listener: new|old>
# Scenarios (from session 01a15a6c):
#   killed  first run: 17:47 to 17:58, killed by TaskStop; run.out gets only the launcher's line
#   resume  second resume: 18:00:51 to 18:04:05, completes; run.out gets "exit 0"
# Pass = the listener emits the "waiting on Stefan" moment within 3 s of replaying it, and an end
# line. Prints the listener's output with replay-relative times.
set -u
scen=$1; which=$2; SPEED=${SPEED:-40}
here=$(cd "$(dirname "$0")" && pwd); src=$(ls ~/.codex/sessions/2026/10/21/*01a15a6c*.jsonl)
w=$(mktemp -d); mkdir -p "$w/sessions/x"; dst="$w/sessions/x/$(basename "$src")"
case $scen in
  killed) from=17:47:00; to=17:58:00; since=2026-10-20T17:47:00; end='codex-sol: no reply (codex exit 127)' ;;
  resume) from=18:00:50; to=18:04:10; since=2026-10-20T18:00:50; end='exit 0' ;;
esac
# The rollout already holds the earlier turns when a resume starts: copy those in at once.
python3 -I - "$src" "$dst" "$from" <<'EOF'
import json, sys
src, dst, frm = sys.argv[1:4]
with open(dst, 'w', encoding='utf-8') as out:
    for l in open(src, encoding='utf-8'):
        if json.loads(l).get('timestamp', '')[11:19] < frm: out.write(l)
EOF
printf 'OpenAI Codex\nsession id: 01a15a6c-85aa-7431-bf7c-f110163dd8ae\n' > "$w/reply.md.log"
: > "$w/run.out"
start=$(date +%s.%N)
if [ "$which" = new ]; then
  python3 -I -u "$here/sol_listen.py" "$w/reply.md.log" "$w/run.out" "$since" --stall-min 0.5 --sessions "$w/sessions" &
else
  # The 21 Oct listener, as armed then, on the human log. Fed the same messages in log form.
  ( cd "$w"; seen=0; while true; do
      mapfile -t lines < <(grep -A1 "^codex$" reply.md.log 2>/dev/null | grep -v -e "^codex$" -e "^--$")
      n=${#lines[@]}; while [ "$seen" -lt "$n" ]; do echo "SOL: ${lines[$seen]:0:280}"; seen=$((seen+1)); done
      if grep -q "^exit" run.out 2>/dev/null; then echo "SOL RUN ENDED: $(grep '^exit' run.out)"; exit 0; fi
      sleep 5; done ) &
fi
lpid=$!
# Replay: append each line at its (scaled) time; old listener also gets log-form messages.
python3 -I -u - "$src" "$dst" "$from" "$to" "$SPEED" "$w/reply.md.log" "$which" <<'EOF'
import json, sys, time, datetime as d
src, dst, frm, to, speed, log, which = sys.argv[1:8]; speed = float(speed)
rows = [l for l in open(src, encoding='utf-8') if frm <= json.loads(l).get('timestamp', '')[11:19] < to]
ts = lambda l: d.datetime.fromisoformat(json.loads(l)['timestamp'].replace('Z', '+00:00')).timestamp()
t0 = ts(rows[0]); w0 = time.time()
with open(dst, 'a', encoding='utf-8') as out, open(log, 'a', encoding='utf-8') as lg:
    for l in rows:
        time.sleep(max(0, (ts(l) - t0) / speed - (time.time() - w0)))
        out.write(l); out.flush()
        p = json.loads(l).get('payload') or {}
        if p.get('type') == 'message' and p.get('role') == 'assistant':
            text = ' '.join(c.get('text', '') for c in p['content'])
            lg.write('codex\n' + text + '\n\n'); lg.flush()
            if 'prompt is ready' in text or 'needs to sign in' in text:
                print(f"REPLAY t+{time.time()-w0:5.1f}s wrote the Stefan moment: {text[:70]}", flush=True)
print(f"REPLAY t+{time.time()-w0:5.1f}s rollout done", flush=True)
EOF
echo "$end" >> "$w/run.out"; echo "REPLAY run.out <- $end"
for i in $(seq 1 30); do kill -0 $lpid 2>/dev/null || break; sleep 1; done
kill -0 $lpid 2>/dev/null && { echo "REPLAY listener still running 30 s after the run ended (no end line)"; kill $lpid; }
rm -rf "$w"
