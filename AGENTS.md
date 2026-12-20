- Rewriting pushed commits (force-push, amend, rebase, squash) loses the project's Lovable history.
- A push to `main` reaches Lovable even when CI fails.
- A merge ships only code. Merging a migration, edge function or auth change, or calling a merge live: read `docs/agents/lovable-cloud.md` first.
- A database read returns at most 1000 rows. Use `readAll` (`src/lib/read-all.ts`).
- `npm run check` is the whole check, install included, and reuses passes: it skips a part that has passed with the same files it reads and the same tools (`strict/parts.ts`, `strict/passes.ts`). A tracked file no part reads and not in `affectsNoCheck` fails the check, which names it. CI runs it in full (`CHECK_FULL=1`) only on PRs into `main` and on `main`. Quicker parts: `npm run typecheck`, `npm run lint`, `npm run strict` (both, plus knip, dependency-cruiser and Deno), `npm test`.
- `npm run test:e2e` starts its own server on a free port. With `E2E_PORT` set, outside CI it reuses any server on that port.
- Ignored files in `.scratch/` are the only copies of client data. Never `git clean -x`.
- Reading a third-party portal: save it raw to `.scratch/leads-dashboard/research/<system>-<date>.md` before summarising.

## Publishing a branch

From the repository root, use `node scripts/checked-push.ts <branch>` for ticket and feature
updates. It runs the full check in a clean checkout of the commit before pushing that SHA to
origin. Fix a failure locally or report the blocker. GitHub still verifies the published change.
