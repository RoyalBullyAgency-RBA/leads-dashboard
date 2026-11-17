# Review guidelines

What a review of a PR in this repo checks on top of the queue runner's own review.

## Skip

- Anything CI already checks (`.github/workflows/check.yml`): types, lint, the unit and browser
  tests, and the migration rules listed at the top of `scripts/check-migrations.mjs`.
- Lovable's generated files: `src/integrations/supabase/`, `supabase/config.toml` and
  `drizzle/migrations/` (`AGENTS.md`, Lovable Cloud; `docs/agents/lovable-cloud.md`).

## Always check

- **Every write path into a table whose changes are logged**, such as Health and the Config
  History. Writes made outside the app count: the edge functions, the timers, migrations, and
  Claude's data step through `query_database`. Find every way rows reach the table, and check
  that each one is logged correctly.
- **Grants and RLS on any new table**, past what CI checks: `authenticated` gets only what the
  browser uses (`docs/agents/lovable-cloud.md`, Migrations), the policies let through only the
  rows meant, and a table the browser mustn't write or read is listed in `READ_ONLY` or `HIDDEN`
  in `scripts/check-migrations.mjs`.
- **No secrets in the diff.** The pre-commit hook (`scripts/hooks/pre-commit`) catches lines that
  look like keys; look for the rest, such as a token in a test, a log line or a doc. The URL and
  publishable key in `.env` are public by design (`AGENTS.md`, Lovable Cloud).
- **A migration already on `main` is never edited** (`docs/agents/lovable-cloud.md`,
  Migrations). Any change to a file in `supabase/migrations/` that `main` already has is
  Important.
