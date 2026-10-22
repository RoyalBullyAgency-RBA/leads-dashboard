-- The recordings timer (#71): Postgres's scheduler (pg_cron) calls the callsling-recordings
-- function every 5 minutes through pg_net, each time with a fresh ticket from the sync's tickets
-- (*_callsling_sync.sql), which are good once for whichever function takes them. It only says
-- "run now"; what is copied is the function's. A run copies a recording a second for about 80 s,
-- so the history's 1,200 recordings (#65) are in within a few hours, and a new call's within 5
-- minutes of the sync storing it.
--
-- Kept apart from the queue's tables, as the sync's timer is, so they apply even where the timer
-- can't. *_callsling_sync_timer.sql installed pg_cron and pg_net.

do $timer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
    or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron or pg_net is not available here, so the recordings have no timer';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;
  -- Scheduling a job under a name already taken replaces it, so this can run again safely.
  perform cron.schedule(
    'callsling-recordings',
    '*/5 * * * *',
    $job$
      select net.http_post(
        url := 'https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/callsling-recordings',
        body := jsonb_build_object('ticket', public.issue_callsling_sync_ticket()),
        headers := '{"content-type": "application/json"}'::jsonb,
        timeout_milliseconds := 300000
      );
    $job$
  );
end;
$timer$;
