-- The fill-in's timer (#157): Postgres's scheduler (pg_cron) runs
-- fill_in_callsling_numbers_and_companies() (*_callsling_fill_in.sql) every hour, so a number or
-- company a trigger missed turns up within the hour. It calls no function over the web, so it
-- needs no ticket.
--
-- Kept apart from the function, as the other timers are, so that applies even where the timer
-- can't. *_callsling_sync_timer.sql installed pg_cron.

do $timer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is not available here, so the CallSling fill-in has no timer';
    return;
  end if;
  create extension if not exists pg_cron;
  -- Scheduling a job under a name already taken replaces it, so this can run again safely.
  perform cron.schedule(
    'callsling-fill-in', '7 * * * *', 'select public.fill_in_callsling_numbers_and_companies()'
  );
end;
$timer$;
