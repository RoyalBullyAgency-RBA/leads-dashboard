# Signed-in users can truncate or rewrite CallSling deliveries and the connection row

Found while checking #63 live (2026-10-22). `authenticated` still holds every privilege (SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER) on `public.callsling_deliveries` and `public.callsling_connection`: Supabase's default grants, never revoked. Row-level security limits row access, but not TRUNCATE, so any signed-in account could wipe the stored webhook deliveries, the record kept exactly as received. The sign-in page has an open "Create account".

## What to build

- A new migration leaving `authenticated` only what the app uses: SELECT on `callsling_deliveries`, and nothing on `callsling_connection` (the browser reads it through `callsling_connection_status()`, a security-definer function). The edge functions write with the service role, which keeps its grants.
- `scripts/check-migrations.mjs` checks that `authenticated` can't TRUNCATE, UPDATE or DELETE either table.
- Applied live with `query_database`, then verified with `information_schema.role_table_grants`.

Also check `clients`, `callsling_companies` and `callsling_numbers` for TRUNCATE and DELETE granted to `authenticated` that the app doesn't use.
