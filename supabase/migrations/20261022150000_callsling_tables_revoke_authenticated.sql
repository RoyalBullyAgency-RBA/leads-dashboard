-- The two CallSling tables of 2026-10-17 (*_callsling_connection.sql) also kept Supabase's
-- default table grants to authenticated (#84): every privilege, TRUNCATE among them, which
-- row-level security doesn't cover. Any signed-in account, and the sign-in page lets anyone make
-- one, could wipe the deliveries, the record kept exactly as received.
--
-- authenticated keeps only what the app uses: it reads deliveries, and reads the connection's
-- status through callsling_connection_status(), a security-definer function, never the table.
-- The edge functions write both with the service role, whose grants stay.

revoke all on public.callsling_connection, public.callsling_deliveries from public, anon, authenticated;
grant select on public.callsling_deliveries to authenticated;
