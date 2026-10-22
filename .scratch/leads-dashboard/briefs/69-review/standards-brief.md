# Standards review: ticket #69 (the 15-minute CallSling sync)

Repo: the working directory (leads-dashboard), branch `ticket-69`, one commit on top of `main`
(e7d7e6f). The diff is `git diff main...HEAD`, also saved as
`.scratch/leads-dashboard/briefs/69-review/change.diff`.

Review the diff against this repo's documented coding standards only (a second reviewer covers
whether it matches the ticket). Standards sources:

- `AGENTS.md` (and `CLAUDE.md`, which includes it)
- `docs/agents/lovable-cloud.md` (migrations: never edit a merged migration; RLS on every table;
  anon granted nothing; a CallSling delivery is always stored)
- `docs/agents/domain.md`, `GLOSSARY.md` (domain vocabulary)
- `docs/adr/0001-callsling-api-through-our-server.md`
- `src/routes/README.md`
- `scripts/check-migrations.mjs` (its header lists the database rules)
- The surrounding code's own idiom: comment density and style (comments cite tickets and say
  whose call a decision was), naming, test style in `src/test/` and `e2e/`.

Also apply this smell baseline (Fowler, Refactoring ch.3). The repo's documented standards
override it; each smell is a judgement call, never a hard violation:

- Mysterious Name: a name that doesn't reveal what it does or holds → rename.
- Duplicated Code: the same logic shape in more than one hunk or file → extract.
- Feature Envy: a function reaching into another object's data more than its own → move it.
- Data Clumps: the same few fields travelling together → bundle into one type.
- Primitive Obsession: a primitive standing in for a domain concept → give it a type.
- Repeated Switches: the same if-cascade on the same type recurring → one shared map.
- Shotgun Surgery: one logical change forcing scattered edits → gather into one module.
- Divergent Change: one module edited for several unrelated reasons → split.
- Speculative Generality: abstraction or hooks for needs the spec doesn't have → delete.
- Message Chains: long a.b().c().d() navigation → hide behind one method.
- Middle Man: a function that mostly delegates → call the target directly.
- Refused Bequest: an implementer ignoring most of what it inherits → composition.

Skip anything tooling enforces (Prettier, ESLint, tsc).

Report, per file/hunk where relevant, (a) every place the diff violates a documented standard,
citing the standard (file + the rule); and (b) any baseline smell you spot, naming it and quoting
the hunk. Mark hard violations apart from judgement calls. Under 400 words. You may run
read-only commands (git, rg, reading files); don't run the test suites.

Notes for this change: `supabase/` is in `.prettierignore`, so long lines there match the
existing functions. The edge function `supabase/functions/callsling-sync/index.ts` is Deno and
isn't typechecked by `tsc`; read it with the shared module's types in mind. Prior art for the
shape: `supabase/functions/_shared/callsling-rows.ts` (`handleHistoryLoad`) and
`callsling-webhook.ts`, with their tests in `src/test/`.
