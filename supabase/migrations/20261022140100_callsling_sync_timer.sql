-- The CallSling sync's timer (#69): Postgres's scheduler (pg_cron) calls the callsling-sync
-- function every 15 minutes through pg_net, each time with a fresh ticket
-- (*_callsling_sync.sql). It only says "run now"; what is read and kept is the function's.
--
-- Kept apart from the sync's tables so they apply even where the timer can't. Lovable Cloud had
-- both extensions available, not installed, on 2026-10-22 (pg_cron 1.6.4, pg_net 0.20.4). Where
-- they aren't available (the migration check's throwaway Postgres), nothing is scheduled.
--
-- The address is the project's own (its URL is public, in .env). pg_net waits up to 5 minutes for
-- the answer, longer than a run takes, so the request stays open for the whole run; the run's
-- result is in public.callsling_sync and pg_net's own net._http_response.

do $timer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
    or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron or pg_net is not available here, so the CallSling sync has no timer';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;
  -- Scheduling a job under a name already taken replaces it, so this can run again safely.
  perform cron.schedule(
    'callsling-sync',
    '*/15 * * * *',
    $job$
      select net.http_post(
        url := 'https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-sync',
        body := jsonb_build_object('ticket', public.issue_callsling_sync_ticket()),
        headers := '{"content-type": "application/json"}'::jsonb,
        timeout_milliseconds := 300000
      );
    $job$
  );
end;
$timer$;
