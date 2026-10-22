# Sol lost control of Chrome on 2026-10-21: diagnosis

Evidence: `../callsling-history-pull-2026-10-21/`, Sol sessions `01a15a6c` and `01a15a82`, the
Claude session `551e7ad2`, and the tests in this folder. Times are UTC. Nothing in
`~/codex-sol.sh` or any rules file was changed; the prototypes are in `prototypes/`.

## 1. Stopping the launcher leaves codex.exe running: confirmed, fix prototyped

- 21 Oct: `TaskStop` at 17:57:29 reported success. At 17:57:47, `codex.exe exec` (PID 11668) was
  still running under the `codex-sol.sh` bash (PID 34540), until `Stop-Process` at 17:57:52.
- Repro (`prototypes/fake-sol.sh`, a stand-in with the launcher's shape: a braced body that pipes
  into a native exe): `TaskStop` killed Claude's two wrapper bash processes. The launcher bash and
  its child survived. The launcher's Windows parent was an MSYS exec stub that had already exited,
  so the parent chain above the launcher is broken. Below it the chain is intact.
- `taskkill /F /T /PID <launcher's winpid>` ended the whole tree. Killing `codex exec` takes its
  own children with it (`cua_node`, `node_repl`, `codex-code-mode-host`, seen 18:43:06), so the
  launcher is the only gap.
- Fix (`prototypes/fake-sol-2.sh`): a watchdog in the launcher waits for its caller to die, then
  tree-kills from its own winpid. With it, `TaskStop` alone left nothing running, and a normal
  run exited cleanly with nothing left over.
- Caveat from question 3: any kill of a browse run, whole-tree or not, leaves its tabs locked.

## 2. A listener for steps that wait on Stefan: prototype passes replays of both 21 Oct runs

On 21 Oct, the first run had no listener. Sol said "The hidden prompt is ready" at 17:48:56, and
Stefan was told at 17:54:26, only because Claude happened to check. The listener used later
(`grep -A1 '^codex$'` on the log) printed only the first line of each message, didn't flag
anything as Stefan's turn, and never ended on a killed run, because `TaskStop` kills the wrapper
before it writes `exit N`.

`prototypes/sol_listen.py` reads the session's rollout JSONL, which is written live. It finds
the session from the log header and starts at the turn that began at launch time, so a late or
re-armed listener misses nothing. It emits `SOL NEEDS STEFAN` for matching lines (a heuristic),
the full final reply, an end line for a completed, failed or killed run, and an alert after N
minutes of silence. `prototypes/replay.sh` replays both 21 Oct runs:

| Replay | Old listener | New listener |
|---|---|---|
| killed run: "hidden prompt is ready" | plain line among the status lines | `SOL NEEDS STEFAN` 0.2 s after it was written |
| killed run: end | nothing; still running 30 s later | `RUN ENDED … WITHOUT a completed turn` |
| completed resume: WHM sign-in | plain line | `SOL NEEDS STEFAN` |
| completed resume: final reply | first line only | full reply, then `RUN ENDED: exit 0` |

It was also used live on today's runs: it caught the kill of run A.

## 3. The frozen tab

### 3a. Tabs left behind by a killed run stay locked: reproduced on a harmless page

Run A opened `http://127.0.0.1:8765/` (a local probe page) and was killed during its sleep, as
on 21 Oct.
- A new session: `cua.getTab` and `claimTab` gave `Tab 810239581 is already part of browser
  session 01a15a9f-4a44-…`, and `browser.tabs.get` gave `Tab not found`.
- Resuming the killed session (what 21 Oct did): `claimTab` returned a handle, but `getAXState`,
  `reload` and `close` all gave **`Error: Debugger unattached`**, the exact 21 Oct error.
- The cua troubleshooting docs name no call to release or reset a session. Only a manual close
  frees the tab.
- 4 s after the kill, the orphaned tab went hidden. Chrome then throttled its timers to once a
  minute, but it kept running (`beats.log`).

### 3b. The freeze itself: not reproduced

- Probe page, 12 checks a minute apart (alternating `getAXState` and screenshot), 13.7 minutes:
  all passed in 40–1,156 ms. The page's heartbeat never stopped, and its tab closed on the first
  try.
- A fresh tab after the kill, 4 reads over 3 minutes: all passed in 61–87 ms. The 18:03
  DOMSnapshot timeout didn't reproduce.
- 21 Oct screenshots from the rollout:
  - Up to 17:53:34 the terminal is normal, at the key prompt, with a 2560×1305 capture.
  - At 17:54:45 (clip) the cursor sits at column 0 of the prompt line. Sol had sent no input
    since 17:48:49.
  - At 17:55:56 (clip) the prompt area is black.
  - At 17:57:08 the capture is **1272×931**: the viewport is half as wide, and the terminal is
    entirely black, scrolled slightly up from the bottom.

Ranked hypotheses (none tested yet; each needs a WHM-like terminal page or Stefan's input):
1. **Not a frozen page.** The Chrome window changed size or screen around 17:55, and the WHM
   terminal re-rendered blank. At a hidden prompt nothing echoes, so it looked dead. Prediction:
   resizing a window with an xterm page at a hidden `read` reproduces the blank, and a reload
   fixes it. On 21 Oct the reload failed only because of 3a.
2. **Input from Stefan's side** (a key, a paste, Ctrl+A) moved the cursor at about 17:54, and
   the terminal state went wrong after that. Prediction: the same keys at a hidden `read`
   reproduce it.
3. **The WHM terminal's connection dropped** after about 8 minutes idle at a prompt. Prediction:
   WHM Terminal left idle at a `read` prompt goes blank with no Sol involved.
4. **A renderer stall from CDP captures while the window was resized or hidden.** That would
   also explain the 18:03 fresh-tab timeout. Prediction: it reproduces only when the window is
   resized or hidden during the checks.

## Follow-up: is a tab left in the background enough to lock it? No

`brief-background.md`: Sol opened two probe tabs and left tab 1 untouched for 8 min 9 s while
reading tab 2 once a minute. After that, tab 1's read, screenshot, reload, second read and close
all worked, and no tab was left over. Both pages reported themselves `visible` and focused the
whole time, so a page the run controls isn't treated as backgrounded. The orphaned tab in 3a
went hidden 4 s after the kill. The lock comes from killing the run that controls the tab, not
from time in the background.

Stefan's recollection (loose): the terminal went black right after he pasted the key with
Ctrl+Shift+V and pressed Enter. That matches the cursor jump at 17:54:45 and the black terminal
by 17:55:56, around the time the viewport halved. It is consistent with hypothesis 1: the
terminal widget stopped drawing, and a reload would have recovered it if the tab hadn't been
locked.

## Applied (Stefan's go, 2026-10-21)

- **Listener:** `~/sol-listen.py` (from `prototypes/sol_listen.py`), plus the "Every Sol launch gets a
  listener" bullet in the global `CLAUDE.md` (backup `CLAUDE.md.bak-2026-10-21-listener`).
- **Watchdog in `~/codex-sol.sh`** (backup `codex-sol.sh.bak-2026-10-21-watchdog`). Tested
  through the real launcher: a normal run exits 0 and leaves nothing running; after `TaskStop`
  mid-run, the launcher, `codex.exe` and Sol's sandbox processes are gone within seconds, with
  the record in `<reply.md>.stopped`. One gotcha the stand-in test missed: as the subshell's last
  command, `taskkill` was exec'd and died with the subshell it killed, so a command has to follow
  it. The script's comment says why.
- **Not applied:** "Sol opens its own tab" (wait for a second occurrence); the black terminal
  (one-off).
