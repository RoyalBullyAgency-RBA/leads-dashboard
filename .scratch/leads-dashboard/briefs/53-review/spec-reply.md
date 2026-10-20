Status: complete — two spec findings in `80488f8`.

- **P2: Empty forwarding lists have no visible state.** #53 requires “Facade emails, each with where it forwards today”; #52 story 14 requires missing fields to say “none yet.” [config.tsx:230](https://github.com/RoyalBullyAgency-RBA/leads-dashboard/blob/80488f8/src/routes/_authed/clients/%24clientId/config.tsx#L230) suppresses forwarding text when the list is empty. An in-memory render confirmed that an existing Facade email with `forwards_to: []` shows neither forwarding information nor “none yet.” Proposed fix: show an explicit empty forwarding state and cover it in Playwright.

- **P2: The migration guard misses inherited write grants.** #53 requires “no insert or update grant to `authenticated`” and a checker that “checks the missing write grants.” [check-migrations.mjs:65](https://github.com/RoyalBullyAgency-RBA/leads-dashboard/blob/80488f8/scripts/check-migrations.mjs#L65) examines only grants directly naming `authenticated`. Adding `GRANT INSERT, UPDATE … TO PUBLIC` in memory still produced a passing checker result, although those privileges extend to authenticated users. The committed migration correctly revokes these grants; this finding concerns regression coverage. Proposed fix: check effective privileges and add an inherited-grant case.

Coverage: examined the supplied diff, relevant whole files, #53, the scoped portions of #52, and all three screenshots. No additional in-scope omissions or scope creep found. The retained name Save button fits #52 story 24’s requirement to preserve renaming.

Checks: pinned migration checker replay passed; omitting the revoke correctly failed. All five contact unit cases passed when replayed through an in-memory assertion harness. The empty-forward rendering and inherited-grant gaps were reproduced.

Vitest and Playwright runners were not run, and live database behaviour remains unverified. Concurrent worktree edits were excluded from this commit review. No files changed and no browser tabs opened.

Recommended next step: address both gaps, then run the full suites in a writable test environment. These fixes and permanent tests are proposals.