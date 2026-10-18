# Review, Standards axis: branch `clients-and-connections` against `main`

Repo: the current working directory, a TanStack Start + Supabase (Lovable Cloud) app. The branch is checked out. The diff is `git diff main...HEAD`, also saved at `.scratch/leads-dashboard/briefs/27-review/change.diff`. For the commits, run `git log main..HEAD --oneline`. Don't review screenshots (`.png`) or `src/routeTree.gen.ts`, which is generated.

## Standards sources

- `AGENTS.md`: the Lovable sync rules, the generated Supabase client files, and secrets.
- `GLOSSARY.md`: the domain terms Client, Channel, Message and Lead, and the words to avoid.
- `docs/agents/domain.md`: use the glossary's vocabulary.
- `src/routes/README.md`: the file-routing conventions.
- The style of the code that existed on `main` before this branch: comment density and voice (short comments saying why, citing who decided and when), naming, the zinc Tailwind palette, and the `db()` untyped client pattern in `src/lib/callsling.ts`.
- `supabase/migrations/*.sql` as they stand on `main`: their style, RLS on every table, `security definer set search_path = ''`, and grants.

Prettier and ESLint are enforced by tooling, so skip formatting.

## Smell baseline

These are judgement calls, always: a documented repo standard overrides them.

- **Mysterious Name**: a function, variable, or type whose name doesn't reveal what it does or holds. → rename it.
- **Duplicated Code**: the same logic shape appears in more than one hunk or file in the change. → extract the shared shape.
- **Feature Envy**: a method that reaches into another object's data more than its own. → move it to that data.
- **Data Clumps**: the same few fields or params keep travelling together. → bundle them into one type.
- **Primitive Obsession**: a primitive or string standing in for a domain concept. → give the concept its own small type.
- **Repeated Switches**: the same switch or if-cascade on the same type recurs across the change. → use polymorphism or one shared map.
- **Shotgun Surgery**: one logical change forces scattered edits across many files. → gather what changes together.
- **Divergent Change**: one file is edited for several unrelated reasons. → split it.
- **Speculative Generality**: abstraction, parameters or hooks for needs the spec doesn't have. → delete it.
- **Message Chains**: long `a.b().c().d()` navigation. → hide the walk behind one method.
- **Middle Man**: a function that mostly just delegates. → call the real target directly.
- **Refused Bequest**: an implementer that ignores most of what it inherits. → use composition.

## Also check (correctness and security, in the same report)

- The SQL in the three new migrations: RLS, grants, the trigger's safety (it must never make a webhook delivery fail), and the seed join.
- The React Query cache invalidation after writes.
- Any way a browser user could break routing or another user's data, beyond the open access the spec deliberately accepts.
- Races in the writes: concurrent link changes, upserts.

## Brief

Report per file or hunk where relevant:

(a) Every place the diff breaks a documented standard. Cite the standard: its file and the rule.

(b) Any baseline smell you spot. Name it and quote the hunk.

(c) Correctness or security bugs. Give each a severity (P1, P2 or P3), say exactly how it fails, and give the file and line.

Breaches of a documented standard can be hard violations. Baseline smells are always judgement calls. Under 600 words.
