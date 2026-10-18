-- Stage 1 of moving the CallSling keys to Lovable Cloud secrets (Stefan, 2026-10-18). Applied
-- before the functions that write it are deployed. The API check records which key it tested as a
-- fingerprint (the first 16 hex digits of its SHA-256), so a test of an older key shows as such.
alter table public.callsling_connection add column api_checked_key_fingerprint text;
