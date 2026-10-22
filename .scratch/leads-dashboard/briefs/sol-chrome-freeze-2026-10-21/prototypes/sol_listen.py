# Prototype listener for a Sol run (codex-sol.sh). Prints one line per event, for Claude's Monitor.
#   python3 -I -u sol_listen.py <reply.md.log> <run.out> <since-utc ISO> [--stall-min N] [--sessions DIR]
# Source: the session's rollout JSONL (structured, written live), found via "session id:" in the
# log. Starts at the first turn that began at or after <since>, so a late or re-armed listener
# still sees every message of this run. Ends on task_complete plus the launcher's exit line, or on
# the exit line alone (killed or failed run), and says which.
import glob, json, os, re, sys, time

log, runout, since = sys.argv[1:4]
stall_min = float(sys.argv[sys.argv.index('--stall-min') + 1]) if '--stall-min' in sys.argv else 4
sessions = sys.argv[sys.argv.index('--sessions') + 1] if '--sessions' in sys.argv else os.path.expanduser('~/.codex/sessions')
# Heuristic only: words Sol uses when a step is Stefan's. A brief convention would make it exact.
NEEDS = re.compile(r"\bStefan\b.*\b(needs?|can|must|should|to) (sign|type|enter|paste|press|log|approve|confirm|check)|waiting (for|on) (Stefan|you)|hidden prompt is ready|key prompt is ready|sign[- ]in page", re.I)

def say(s): print(s, flush=True)
def exit_line():
    # The wrapper's "exit N" line, or the launcher's own last word: a TaskStop kills the wrapper
    # before it can write "exit N" (21 Oct run.out held only "codex-sol: no reply (codex exit 127)").
    try: ls = [l.strip() for l in open(runout, encoding='utf-8', errors='replace')]
    except FileNotFoundError: return None
    return next((l for l in ls if l.startswith('exit ')), None) or \
        next((l for l in ls if re.match(r'codex-sol: (no reply|reply written|codex exited)', l)), None)

t0 = time.time(); sid = None
while not sid:
    try: sid = next((l.split()[2] for l in open(log, encoding='utf-8', errors='replace') if l.startswith('session id:')), None)
    except FileNotFoundError: pass
    if not sid:
        e = exit_line()
        if e: say(f"SOL ENDED before a session started ({e})"); sys.exit(0)
        if time.time() - t0 > 120: say("SOL NO SESSION after 2 min: check the log"); sys.exit(1)
        time.sleep(1)
path = None
while not path:
    hits = glob.glob(os.path.join(sessions, '**', f'rollout-*{sid}.jsonl'), recursive=True)
    path = hits[0] if hits else None
    if not path: time.sleep(1)
say(f"SOL session {sid}")

f = open(path, encoding='utf-8'); started = False; done = False; last = time.time(); stalled = False; buf = ''
while True:
    chunk = f.readline()
    if chunk:
        buf += chunk
        if not buf.endswith('\n'): continue  # partial line: wait for the rest
        line, buf = buf, ''
        o = json.loads(line); p = o.get('payload') or {}; ts = o.get('timestamp', '')
        if not started:
            started = o.get('type') == 'event_msg' and p.get('type') == 'task_started' and ts >= since
            continue
        last = time.time()
        if stalled: say("SOL ACTIVE again"); stalled = False
        if p.get('type') == 'message' and p.get('role') == 'assistant':
            text = ' '.join(c.get('text', '') for c in p.get('content', [])).strip()
            if p.get('phase') == 'final_answer': continue  # reported with task_complete
            tag = 'SOL NEEDS STEFAN' if NEEDS.search(text) else 'SOL'
            say(f"{tag} [{ts[11:19]}Z]: " + ' / '.join(x for x in text.splitlines() if x.strip())[:600])
        elif o.get('type') == 'event_msg' and p.get('type') == 'task_complete':
            done = True
            say("SOL DONE, reply: " + ' / '.join(x for x in (p.get('last_agent_message') or '').splitlines() if x.strip())[:500])
        continue
    e = exit_line()
    if e:
        say(f"SOL RUN ENDED: {e}" + ('' if done else ' WITHOUT a completed turn (killed or failed): check run.out and the log'))
        sys.exit(0)
    if started and not stalled and time.time() - last > stall_min * 60:
        say(f"SOL SILENT for {stall_min:g} min and the launcher hasn't exited: check it"); stalled = True
    time.sleep(1)
