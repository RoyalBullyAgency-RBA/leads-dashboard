# Review PR #87 (fixes #84) before merge

Repo: leads-dashboard (this workdir, on `main`). The change is in `.scratch/leads-dashboard/briefs/87-review/change.diff`
(diff of branch `claude/issue-84-lvskjp` against main); the spec is issue #84 in `spec-84.md` beside it.
A cloud Claude session wrote it; Claude locally re-ran typecheck, 182 unit tests, `npm run check:migrations`
and lint, all clean. Stefan (they/them) has authorised the merge once review is clean.

Review independently for:
1. **Correctness of the migration** `20261022150000_callsling_tables_revoke_authenticated.sql`: after it,
   does `authenticated` keep exactly SELECT on `callsling_deliveries` and nothing on `callsling_connection`?
   Does anything the app or the edge functions do still need a privilege this removes? Check
   `src/` (browser reads), `supabase/functions/` (service role), and the security-definer function
   `callsling_connection_status()` in `supabase/migrations/`. Does revoking from `public` break anything?
2. **The new check rule** in `scripts/check-migrations.mjs` (authenticated may not TRUNCATE or DELETE any
   public table): is it correct, and would it wrongly fail an existing table that legitimately needs DELETE?
3. **Spec fit**: does it do what #84 asks, and anything it asks that is missing?
4. **Doc change** in `docs/agents/lovable-cloud.md`: accurate?

Rank findings by severity (P0 blocks merge, P1 should fix before merge, P2 later). Say plainly if there is
nothing blocking.
