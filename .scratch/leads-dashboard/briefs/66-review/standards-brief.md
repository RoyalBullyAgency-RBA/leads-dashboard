# Review: coding standards of branch `ticket-66` (#66, the CallSling relay)

You are reviewing one axis only: does the change follow this repo's documented coding standards?
A separate review checks it against the spec; don't do that here.

## The change

- Repo: the working directory (`leads-dashboard`), branch `ticket-66`, one commit on top of
  `main`: `0391c95`. A PHP relay (`relay/index.php`, `.htaccess`, `README.md`) for our WHM server,
  its black-box tests (`src/test/callsling-relay.test.ts`, which spawn `php -S` in front of a fake
  CallSling), a shared edge-function module (`supabase/functions/_shared/callsling-api.ts`) and its
  tests, the API test function switched to go through the relay, and small page and doc edits.
- Diff: `git diff main...HEAD`, also saved at `.scratch/leads-dashboard/briefs/66-review/change.diff`.
- Read the changed files whole where a hunk needs context.

## Standards sources

- `AGENTS.md` (and `CLAUDE.md`, which only includes it)
- `GLOSSARY.md`, `docs/agents/domain.md`, `docs/agents/issue-tracker.md`,
  `docs/agents/lovable-cloud.md`, `docs/agents/ops-dependencies.md` (its rules: link, never copy)
- `docs/adr/0001-callsling-api-through-our-server.md`
- The surrounding code's own idiom: comment density and style (comments say why, cite tickets),
  naming, how existing modules (`supabase/functions/_shared/callsling-keys.ts`,
  `supabase/functions/_shared/callsling-webhook.ts`) and tests (`src/test/callsling-keys.test.ts`,
  `src/test/callsling-webhook.test.ts`) are written.
- Tooling already enforces Prettier, ESLint and `tsc --noEmit` on the TypeScript: all pass. Skip
  anything they cover. Nothing lints the PHP.

## Smell baseline (Fowler, _Refactoring_ ch. 3)

Applies even where the repo documents nothing. A documented repo standard always wins; where it
endorses something below, suppress the smell. Each is a judgement call, never a hard violation.

- **Mysterious Name**: a function, variable, or type whose name doesn't reveal what it does or holds. → rename it; if no honest name comes, the design's murky.
- **Duplicated Code**: the same logic shape appears in more than one hunk or file in the change. → extract the shared shape, call it from both.
- **Feature Envy**: a method that reaches into another object's data more than its own. → move the method onto the data it envies.
- **Data Clumps**: the same few fields or params keep travelling together (a type wanting to be born). → bundle them into one type, pass that.
- **Primitive Obsession**: a primitive or string standing in for a domain concept that deserves its own type. → give the concept its own small type.
- **Repeated Switches**: the same `switch`/`if`-cascade on the same type recurs across the change. → replace with polymorphism, or one map both sites share.
- **Shotgun Surgery**: one logical change forces scattered edits across many files in the diff. → gather what changes together into one module.
- **Divergent Change**: one file or module is edited for several unrelated reasons. → split so each module changes for one reason.
- **Speculative Generality**: abstraction, parameters, or hooks added for needs the spec doesn't have. → delete it; inline back until a real need shows.
- **Message Chains**: long `a.b().c().d()` navigation the caller shouldn't depend on. → hide the walk behind one method on the first object.
- **Middle Man**: a class or function that mostly just delegates onward. → cut it, call the real target direct.
- **Refused Bequest**: a subclass or implementer that ignores or overrides most of what it inherits. → drop the inheritance, use composition.

## What to report

Per file/hunk where relevant: (a) every place the diff violates a documented standard, citing the
standard (file + the rule); and (b) any baseline smell you spot, named, with the hunk quoted.
Distinguish hard violations from judgement calls: documented-standard breaches can be hard, but
baseline smells are always judgement calls, and a documented repo standard overrides the
baseline. Incidental bugs you notice (security of the relay especially) are welcome, labelled as
such. Under 400 words.
