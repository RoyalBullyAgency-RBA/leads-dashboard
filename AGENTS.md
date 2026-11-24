# Royal Bully leads dashboard

Keeps every client's leads in one place, and each client's config. Built in Lovable. Uses bun.

- Rewriting pushed commits (force-push, amend, rebase, squash) loses the project's Lovable history.
- A push to `main` reaches Lovable even when CI fails.
- A merge ships only code. Merging a migration, edge function or auth change, or calling a merge live: read `docs/agents/lovable-cloud.md` first.
- CI doesn't typecheck `supabase/functions/*/index.ts` or `_shared/*-db.ts`.
- A database read returns at most 1000 rows. Use `readAll` (`src/lib/read-all.ts`).
- `npm run test:e2e` reuses any server on its port. Set `E2E_PORT` per checkout.
- Ignored files in `.scratch/` are the only copies of client data. Never `git clean -x`.
- Reading a third-party portal: save it raw to `.scratch/leads-dashboard/research/<system>-<date>.md` before summarising.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

- `needs-triage`: not evaluated yet
- `needs-info`: waiting on more information
- `ready-for-agent`: fully specified, an agent can build it
- `ready-for-human`: needs a person to do it
- `wontfix`: will not be done

### Domain docs

Single-context. See `docs/agents/domain.md`.
