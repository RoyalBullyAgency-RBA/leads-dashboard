-- Health's Facade email copy row (*_facade_email_copies.sql, #200) turns amber for 7 days after a
-- copy to an unknown domain and clears on its own, so the database rates it every 5 minutes too,
-- straight in SQL: no function to deploy, no ticket. Kept apart from the tables, as the other
-- timers are, so they apply even where the timer can't. *_callsling_sync_timer.sql installed
-- pg_cron.

do $timer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is not available here, so the Facade email copy row has no timer';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('facade-email-health', '*/5 * * * *', 'select public.check_facade_email_health()');
end;
$timer$;
