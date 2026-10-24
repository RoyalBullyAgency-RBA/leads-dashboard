-- Health's database check (*_health.sql) counts a failed sync run as "not reached" only when the
-- chain's failure was recorded by that run or since (#98, Sol's review of #103). Before, any failed
-- chain row did, so a stale allowlist failure could hide a storage failure of the sync's own. The
-- sync now records the chain at the end of every run (supabase/functions/_shared/callsling-sync.ts).
--
-- The function is the one in *_health.sql with that one condition added.

create or replace function public.check_callsling_health()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  sync public.callsling_sync;
  connection public.callsling_connection;
  last_delivery timestamptz;
  last_ended timestamptz;
  ran text;
  failed_first text;
  sync_result jsonb;
  refused_result jsonb;
begin
  select * into sync from public.callsling_sync where id;
  select * into connection from public.callsling_connection where id;
  select max(received_at) into last_delivery from public.callsling_deliveries;

  -- The 15-minute sync: its timer starts a run every 15 minutes, so one that hasn't ended a run for
  -- 45 has stopped, whatever the last run said.
  last_ended := coalesce(sync.last_run_ended_at, sync.last_run_started_at);
  ran := format('Last run %s: %s', public.health_time(sync.last_run_started_at),
    coalesce(sync.last_run_message, 'no result recorded'));
  -- A failed run whose cause a part of the chain already shows as failed isn't a second fault.
  select case h.key
      when 'server' then 'Our server'
      when 'relay-secret' then 'Relay secret'
      when 'allowlist' then 'CallSling''s allowlist'
      when 'api-key' then 'API key'
      when 'rate-limit' then 'Rate limit'
    end
    into failed_first
    from public.health h
    where h.system = 'callsling' and h.status = 'failed'
      and h.key in ('server', 'relay-secret', 'allowlist', 'api-key', 'rate-limit')
      -- Recorded by that run or since, so an older failure doesn't hide a fault of its own.
      and h.checked_at >= sync.last_run_started_at
    order by array_position(array['server', 'relay-secret', 'allowlist', 'api-key', 'rate-limit'], h.key)
    limit 1;
  sync_result := case
    when last_ended is null then
      jsonb_build_object('status', 'failed', 'message', 'The sync has never run. Its timer may not be set up.')
    when last_ended < now() - interval '45 minutes' then
      jsonb_build_object('status', 'failed', 'message',
        format('No run has ended since %s; its timer may have stopped. %s', public.health_time(last_ended), ran))
    when sync.last_run_outcome = 'failed' and failed_first is not null then
      jsonb_build_object('status', 'not-reached', 'message', format('Not reached: %s failed first. %s', failed_first, ran))
    when sync.last_run_outcome = 'failed' then
      jsonb_build_object('status', 'failed', 'message', ran)
    when sync.last_run_outcome in ('rate-limited', 'waiting') then
      jsonb_build_object('status', 'warn', 'message', ran)
    else
      jsonb_build_object('status', 'ok', 'message', ran)
  end;

  -- Refused deliveries: amber while the latest delivery CallSling sent was refused, so a broken
  -- signature is noticed without a stray probe turning the menu red.
  refused_result := case
    when connection.last_refused_at is null then
      jsonb_build_object('status', 'ok', 'message', 'None refused.')
    when last_delivery is null or connection.last_refused_at > last_delivery then
      jsonb_build_object('status', 'warn', 'message', format('Last delivery refused %s: %s',
        public.health_time(connection.last_refused_at), coalesce(connection.last_refused_reason, 'no reason recorded')))
    else
      jsonb_build_object('status', 'ok', 'message', format('None refused since the last delivery. The last refused was %s: %s',
        public.health_time(connection.last_refused_at), coalesce(connection.last_refused_reason, 'no reason recorded')))
  end;

  perform public.record_health(jsonb_build_array(
    sync_result || jsonb_build_object('system', 'callsling', 'key', 'sync'),
    -- The webhook: information only, so a quiet day isn't an alarm but a long silence can be spotted.
    jsonb_build_object('system', 'callsling', 'key', 'webhook', 'status', 'info', 'message',
      case when last_delivery is null then 'Nothing received yet.'
        else format('Last delivery %s.', public.health_time(last_delivery)) end),
    refused_result || jsonb_build_object('system', 'callsling', 'key', 'refused-deliveries')
  ));
end;
$$;
