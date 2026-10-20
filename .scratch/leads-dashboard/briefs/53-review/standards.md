# Review: coding standards, ticket #53

You're reviewing one commit in the repo at your working directory (a git worktree of
`RoyalBullyAgency-RBA/leads-dashboard`, branch `client-contacts`, commit `80488f8`). The diff
against `origin/main` is in `.scratch/leads-dashboard/briefs/53-review/change.diff`
(`git diff origin/main...HEAD`, screenshots left out); the commit is `git log origin/main..HEAD`.
Read the changed files whole where the diff alone isn't enough.

This is the **Standards** axis only. A separate review covers whether it matches the spec, so
don't judge that.

## Standards sources

- `AGENTS.md` (repo rules: Lovable sync, secrets, migrations)
- `docs/agents/lovable-cloud.md` (migrations: never edit one on `main`; `check:migrations` rules)
- `docs/agents/ops-dependencies.md` ("link, never copy" ops facts into repo files)
- `GLOSSARY.md` (domain terms; use them, avoid the listed synonyms)
- The surrounding code's own conventions: comment density and voice (comments say why, cite
  the ticket), naming, how `src/lib/*.ts` reads tables, how `e2e/*.spec.ts` uses
  `e2e/fake-backend.ts`. Compare with `src/lib/clients.ts`, `src/lib/routing.ts`,
  `e2e/clients.spec.ts`, `supabase/migrations/20261018120000_clients.sql`.

Skip anything ESLint, Prettier or `tsc` already enforce (they pass).

## Smell baseline

Apply these Fowler smells as judgement calls; a documented repo standard overrides them.

- **Mysterious Name**: a name that doesn't reveal what it does or holds. → rename.
- **Duplicated Code**: the same logic shape in more than one hunk or file. → extract.
- **Feature Envy**: a function reaching into another object's data more than its own. → move it.
- **Data Clumps**: the same few fields or params travelling together. → bundle into one type.
- **Primitive Obsession**: a primitive standing in for a domain concept. → give it a type.
- **Repeated Switches**: the same switch/if-cascade on the same type recurs. → one shared map.
- **Shotgun Surgery**: one logical change forcing scattered edits. → gather into one module.
- **Divergent Change**: one module edited for several unrelated reasons. → split it.
- **Speculative Generality**: abstraction or hooks for needs the spec doesn't have. → delete.
- **Message Chains**: long `a.b().c().d()` navigation. → hide behind one method.
- **Middle Man**: something that mostly delegates onward. → call the target directly.
- **Refused Bequest**: an implementer ignoring most of what it inherits. → use composition.

## What to report

Per file/hunk where relevant: (a) every place the diff breaks a documented standard, citing
the file and the rule; (b) any baseline smell, named, with the hunk quoted. Mark documented
breaches as hard violations and smells as judgement calls. Also report real bugs you trip
over (a wrong query, a broken check), labelled as such. Under 400 words.
