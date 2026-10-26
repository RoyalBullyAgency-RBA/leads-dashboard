-- The CallSling page hands its checks to Health (#101, spec #95). Health's "Check now" replaces the
-- API test, so the callsling-api-check function and the columns it wrote go, and with them the
-- status function the page read them through. The connection row keeps what the webhook writes
-- (the last refused delivery), which Health's database check reads (*_health.sql).

drop function public.callsling_connection_status();

alter table public.callsling_connection
  drop column api_checked_at,
  drop column api_checked_key_fingerprint,
  drop column api_check_status,
  drop column api_check_message;
