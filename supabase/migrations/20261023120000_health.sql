-- Health (#96, spec #95): one row per dependency the app relies on, with its latest result, and a
-- change log that keeps every change of a row's status, dated, forever (Stefan: changes only). The
-- Health page reads both, and the menus' red mark reads the first.
--
-- Every writer reports through record_health(), a batch of results at a time: the database's own
-- check below, the sync and the recordings step, and "Check now". A later effort adds its rows by
-- recording new keys under its own system; a row's label and order on the page live in the
-- browser (src/lib/health.ts). The change log is written by a trigger, so no writer can forget it.
--
-- Anyone signed in reads both; only the database and the functions (service role) write them. The
-- anon role gets nothing.

create table public.health (
  -- The system the dependency belongs to ('callsling'), and the dependency's key within it.
  system text not null,
  key text not null,
  -- Only `failed` makes the red mark (Stefan). `warn` is amber, `info` is for reading only, and
  -- `not-reached` means an earlier part of the same chain failed first, so this one wasn't tried.
  status text not null check (status in ('ok', 'failed', 'warn', 'info', 'not-reached')),
  checked_at timestamptz not null,
  -- Set on entering `failed`, kept while it stays failed, cleared on leaving it.
  failing_since timestamptz,
  -- The server's or CallSling's own message, with keys and secrets masked by the writer. A time
  -- in it is written in ISO 8601, so the page can show it in the browser's time zone.
  message text,
  -- When the writer will try again (CallSling's rate-limit pause).
  retry_at timestamptz,
  primary key (system, key)
);
alter table public.health enable row level security;
create policy "Signed-in users read Health" on public.health
  for select to authenticated using (true);
revoke all on public.health from public, anon, authenticated;
grant select on public.health to authenticated;

create table public.health_changes (
  id bigint generated always as identity primary key,
  system text not null,
  key text not null,
  -- Null for a row's first result.
  from_status text,
  to_status text not null,
  changed_at timestamptz not null,
  -- The row's message at the time.
  message text
);
alter table public.health_changes enable row level security;
create policy "Signed-in users read Health's changes" on public.health_changes
  for select to authenticated using (true);
create index health_changes_newest on public.health_changes (changed_at desc, id desc);
revoke all on public.health_changes from public, anon, authenticated;
grant select on public.health_changes to authenticated;

-- Kept forever: nothing changes or removes an entry, whoever asks.
create function public.refuse_health_change_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Health''s changes are kept as they happened: % is refused', tg_op;
end;
$$;
revoke all on function public.refuse_health_change_edit() from public, anon, authenticated;
create trigger refuse_health_change_edit
  before update or delete on public.health_changes
  for each row execute function public.refuse_health_change_edit();
create trigger refuse_health_changes_truncate
  before truncate on public.health_changes
  for each statement execute function public.refuse_health_change_edit();

-- One entry per change of status: a row's first result, and every result whose status differs
-- from the one before. The same status again adds nothing.
create function public.log_health_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.health_changes (system, key, from_status, to_status, changed_at, message)
      values (new.system, new.key, null, new.status, new.checked_at, new.message);
  elsif old.status is distinct from new.status then
    insert into public.health_changes (system, key, from_status, to_status, changed_at, message)
      values (new.system, new.key, old.status, new.status, new.checked_at, new.message);
  end if;
  return null;
end;
$$;
revoke all on function public.log_health_change() from public, anon, authenticated;
create trigger log_health_change
  after insert or update on public.health
  for each row execute function public.log_health_change();

-- Records a batch of results: a JSON array of {system, key, status, message, retry_at}. Each
-- replaces its row's latest result, checked now.
create function public.record_health(results jsonb)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  -- One at a time, so a batch naming a row twice keeps the last.
  for result in select value from jsonb_array_elements(results) loop
    insert into public.health as h (system, key, status, checked_at, failing_since, message, retry_at)
      values (
        result ->> 'system',
        result ->> 'key',
        result ->> 'status',
        now(),
        case when result ->> 'status' = 'failed' then now() end,
        result ->> 'message',
        (result ->> 'retry_at')::timestamptz
      )
      on conflict (system, key) do update
        set status = excluded.status,
            checked_at = excluded.checked_at,
            failing_since = case
              when excluded.status <> 'failed' then null
              when h.status = 'failed' then coalesce(h.failing_since, excluded.checked_at)
              else excluded.checked_at
            end,
            message = excluded.message,
            retry_at = excluded.retry_at;
  end loop;
end;
$$;
revoke all on function public.record_health(jsonb) from public, anon, authenticated;
grant execute on function public.record_health(jsonb) to service_role;

-- A time as a message writes it: ISO 8601 in UTC, which the page shows in the browser's time zone.
create function public.health_time(at timestamptz)
returns text
language sql immutable
set search_path = ''
as $$
  select to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
$$;
revoke all on function public.health_time(timestamptz) from public, anon, authenticated;

-- The rows the database checks by itself, every 5 minutes (*_health_timer.sql), so a stopped sync
-- is noticed even though nothing else is running. Plain SQL over the tables that already hold
-- these, so it runs even when the edge functions don't. "Check now" runs it too.
create function public.check_callsling_health()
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
revoke all on function public.check_callsling_health() from public, anon, authenticated;
grant execute on function public.check_callsling_health() to service_role;
