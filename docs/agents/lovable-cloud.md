# Shipping to Lovable Cloud

How a change on `main` reaches the live app, and when a merge counts as done.

## Code and database changes ship separately

- **Code** syncs on its own: a push to `main` reaches Lovable's project `d10e05ce`, which rebuilds.
- **Database changes** (`supabase/migrations/*.sql`) don't apply themselves. On 2026-10-18 the four
  migrations merged in #33 were still missing from the live database half an hour later. The new
  pages failed until Stefan applied them in Lovable: it may show them as pending for approval, or
  its chat can be asked to "apply the pending migrations in supabase/migrations". Only Stefan can do
  this step. Ask him for it in the same message that reports the merge.

## A merge is done when the live check passes

After any merge that adds a migration, run `npm run check:live-schema`. It reads every table the
migrations create through the public API (read-only) and names any table that isn't live yet.
Report the merge as done only once it passes. Until then, report it as merged but not live.

## Migrations

- `npm run check:migrations` applies every migration to a throwaway Postgres and checks three
  rules:
  - every public table has row-level security;
  - the anon role is granted nothing;
  - a CallSling delivery is always stored, whatever its payload.

  CI runs it on every push.
- A migration that has reached `main` is never edited, because Lovable may have applied it. Change
  it with a new migration. A migration that exists only on an unmerged branch may still be edited in
  place.
