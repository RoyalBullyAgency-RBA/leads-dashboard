# Claude's answer, written before Sol's (2026-10-17)

Given to Stefan in chat after his /ask-matt request, before the brief to Sol was written.

- Route: `/prototype`, UI branch (Stefan wants it to look good first; the map already planned
  "the screen a rep uses" as a prototype for Stefan to try).
- Three structurally different variants, switchable from a floating bottom bar, each covering
  a presentable entry page (not a marketing landing page), sign in, create account, and the
  signed-in shell landing on the one settled view: CallSling calls grouped by campaign name,
  with the company kept. Fake data, stubbed auth, nothing live (read-only).
- The look is Claude's; what's on screen and in what order is Stefan's, settled by reacting.
- Lives on a `prototype/...` branch, not `main`, so it never syncs to Lovable; run locally.
- Open decision for Stefan: who may create an account. Staff-only sign-in is settled, so open
  sign-up conflicts. Claude's lean: sign-up allowed only for @royalbully.net addresses; the
  alternative is admin invites. The prototype would show the lean unless Stefan objects.
