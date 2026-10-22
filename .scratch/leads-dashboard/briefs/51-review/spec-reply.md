Status: complete. The implementation is partial against #51.

- **P2 — Source filtering gives the chart a different population.** The address decision says the “band, analytics and list then count that Source’s people only.” [leads.ts:150](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/leads.ts:150) filters individual calls by Source, while the list uses each Lead’s latest Source. A synthetic Google selection returned one Lead with one call, but the chart counted two calls, including another Lead now attributed elsewhere.

- **P2 — Folding one Lead hides the next Lead’s history.** Story **41** requires “every call … shown by default.” [client-leads.tsx:427](C:/Users/Anon/Code/Work/leads-dashboard/src/components/client-leads.tsx:427) retains the collapsed state when the Lead changes. Reproduced: open A, fold its calls, open B; B’s one call remains hidden.

- **P2 — Stored zero durations disappear.** Story **41** requires each call’s length; story **28** requires the last conversation’s length. Truthiness checks omit known `0` values in [the call card](C:/Users/Anon/Code/Work/leads-dashboard/src/components/client-leads.tsx:489) and [the sentence](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/leads.ts:197). Reproduced: stored zero seconds displays no `0:00`.

- **P2 — Equal timestamps can invent a Follow-up.** Story **16** requires an answered call “before their latest call.” [leads.ts:176](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/leads.ts:176) checks object identity instead of an earlier timestamp. Two answered calls with identical timestamps become Follow-up; the reference prototype compares timestamps strictly.

- **P3 — The required Follow-ups screenshot is missing.** Testing Decisions, seam 2 requires screenshots of both tabs. [leads.spec.ts:151](C:/Users/Anon/Code/Work/leads-dashboard/e2e/leads.spec.ts:151) opens Follow-ups without taking one. The 11 existing screenshots also omit that step.

Coverage: examined the 13-file diff, all 52 stories, implementation/testing decisions, both test seams and prototype reference; inspected two prior screenshots. No scope creep found in that diff.

Checks: four synthetic, in-memory probes against production code reproduced the functional findings. These establish behavior, not occurrence in live data. Full typecheck, lint, Vitest and Playwright were not run; prior artifacts do not establish their current results. No files changed or browser tabs opened.

Recommended next step: fix the four behaviors, add regression coverage and the missing screenshot, then run the required checks.