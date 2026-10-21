-- The two CallSling tables of 2026-10-17 (*_callsling_connection.sql) never revoked Supabase's
-- default table grants to anon (#63). Row-level security kept anon from reading or writing their
-- rows, but anon still held every privilege, TRUNCATE among them, which row-level security doesn't
-- cover. The repo's rule is that anon is granted nothing, as every later table does.
--
-- Nothing in the app uses anon on them: the browser reads deliveries signed in, and the edge
-- functions use the service role.

revoke all on public.callsling_connection, public.callsling_deliveries from public, anon;
