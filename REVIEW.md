# Review guidelines

What a review of a PR in this repo reports, for Sol and for any local review. Tag each finding
Important, Nit or Pre-existing.

## Important

An Important finding blocks the merge. It breaks behaviour, loses or exposes data, or blocks a
rollback. It gives a file and a line, plus either:

- a failure scenario concrete enough to become a failing test; or
- the later cost it causes, and the rule it breaks, as written in `AGENTS.md`, `docs/agents/`,
  `GLOSSARY.md` or the issue the PR closes.

A finding without these is a Nit at most.

## Nit

A Nit never blocks. Post at most five per review.

## Pre-existing

A problem in code the PR didn't change. It doesn't block, and becomes a follow-up issue. One that
loses or exposes data is Important instead.

## Skip

- Anything CI already checks (`.github/workflows/check.yml`): types, lint, the unit and browser
  tests, and the migration rules listed at the top of `scripts/check-migrations.mjs`.
- Lovable's generated files: `src/integrations/supabase/`, `supabase/config.toml` and
  `drizzle/migrations/` (`AGENTS.md`, Cloud integration; `docs/agents/lovable-cloud.md`).

## Always check

- **Every write path into a table whose changes are logged**, such as Health and the Config
  History (#108). Writes made outside the app count: the edge functions, the timers, migrations,
  and Claude's data step through `query_database`. Find every way rows reach the table, and check
  that each one is logged correctly.
- **Grants and RLS on any new table**, past what CI checks: `authenticated` gets only what the
  browser uses (`docs/agents/lovable-cloud.md`, Migrations), the policies let through only the
  rows meant, and a table the browser mustn't write or read is listed in `READ_ONLY` or `HIDDEN`
  in `scripts/check-migrations.mjs`.
- **No secrets in the diff.** The pre-commit hook catches lines that look like keys (`AGENTS.md`,
  Secrets); look for the rest, such as a token in a test, a log line or a doc. The URL and
  publishable key in `.env` are public by design (`AGENTS.md`, Cloud integration).
- **A migration already on `main` is never edited** (`docs/agents/lovable-cloud.md`,
  Migrations). Any change to a file in `supabase/migrations/` that `main` already has is
  Important.
