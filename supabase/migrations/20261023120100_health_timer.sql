-- Health's own timer (#96): Postgres's scheduler (pg_cron), which runs the sync's and the
-- recordings' timers, runs the database's check (check_callsling_health(), *_health.sql) every 5
-- minutes. It calls no function over the web, so it needs no ticket, and keeps the sync's,
-- webhook's and refused deliveries' rows current even while the edge functions don't run.
--
-- Kept apart from the tables, as the other timers are, so they apply even where the timer can't.
-- *_callsling_sync_timer.sql installed pg_cron.

do $timer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is not available here, so Health has no timer';
    return;
  end if;
  create extension if not exists pg_cron;
  -- Scheduling a job under a name already taken replaces it, so this can run again safely.
  perform cron.schedule('health-check', '*/5 * * * *', 'select public.check_callsling_health()');
end;
$timer$;
