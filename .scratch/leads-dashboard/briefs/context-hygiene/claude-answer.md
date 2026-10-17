# Claude's answer, written before Sol's reply (2026-10-17)

**Cause.** Mostly the pointers. `AGENTS.md` "Start here" sends every agent into ops first, and
the ops trackers cover many unrelated efforts, so a "what's next" question gets answered from
there. The copied "from royal-bully-ops" comments on #6, #7, #10 and #11 add more: each is a
snapshot of ops on the day it was copied, with nothing marking it stale when ops moves on.

**Recommendation: this repo owns its own facts; ops is a source, not a starting point.**

- `AGENTS.md`: "Start here" lists only this repo (issues, #12 as the map, `GLOSSARY.md`). One
  rule: read ops only when a ticket names a specific ops file for a specific fact, and never
  answer "what's next" from ops trackers.
- `GLOSSARY.md`: copy in the few terms it borrows (Client, Facade email, Own email, Facade
  phone, Own phone, Contact point), so nothing defers to ops.
- Issues: the decisions in the copied ops comments that still hold move into the issue body as
  this repo's own, dated; the comments themselves stay as history.
- Dependencies on ops (which facades exist, Client contact facts) become one short section in
  #7 (Client config): what the dashboard needs from ops, with a link, read when building that
  step.
- Ops: the leads-dashboard ticket there gets closed or points here, so ops agents don't treat it
  as live.

Alternatives considered: cutting every ops link (loses the real dependencies); keeping the links
but adding "check dates" warnings (doesn't stop the wrong starting point).
