-- Where each Facade phone rings (#113, spec #102 stories 29-32). CallSling's API can neither read
-- nor set the number a tracking number rings (#7, #94), so staff type it on the Client's config
-- page. The browser compares it with the Client's Own phones (src/lib/contacts.ts), and the
-- database's 5-minute check records Health's ring-to row from it, with no CallSling request.
--
-- One row per tracking number, with the Client whose config page it was last typed on, which its
-- History is logged under. The Client it is checked for is the one the number's company is linked
-- to now, on the config page and here (review of #152, F1): a number whose company is relinked
-- keeps where it rings, checked against its new Client's Own phones, and typing it there moves the
-- row. The Facade phone's number is kept as the page showed it, so History and Health can name it.
-- Clearing a ring-to keeps the row with none, so the browser removes nothing.
--
-- Every change is in the Client's History (*_config_history.sql), written by a trigger as the
-- contacts' forwarding is: a row arriving at a Client with a ring-to is logged as set, one leaving
-- it as cleared, and a change within one Client before and after. Signed-in users read and write
-- it; access rules stay deferred (#12). The anon role gets nothing.

create table public.facade_phone_ring_tos (
  -- CallSling's ID for the Facade phone, as text, as the numbers table keeps it.
  tracking_number_id text primary key,
  client_id uuid not null references public.clients (id),
  -- The Facade phone as the config page showed it ("+15550100801").
  phone_number text not null,
  -- As typed; null is "not set".
  ring_to text check (ring_to is null or btrim(ring_to) <> ''),
  created_at timestamptz not null default now()
);
alter table public.facade_phone_ring_tos enable row level security;
create policy "Signed-in users read ring-to numbers" on public.facade_phone_ring_tos
  for select to authenticated using (true);
create policy "Signed-in users set ring-to numbers" on public.facade_phone_ring_tos
  for insert to authenticated with check (true);
create policy "Signed-in users change ring-to numbers" on public.facade_phone_ring_tos
  for update to authenticated using (true) with check (true);
revoke all on public.facade_phone_ring_tos from public, anon, authenticated;
-- The browser upserts a row by its tracking number, and PostgREST's upsert updates every column it
-- names, the conflict column too.
grant select,
  insert (tracking_number_id, client_id, phone_number, ring_to),
  update (tracking_number_id, client_id, phone_number, ring_to)
  on public.facade_phone_ring_tos to authenticated;

-- A ring-to number set, changed or cleared, as "+15550100801 → (214) 555-0100", "→ not set" when
-- there is none. A row that arrives at a Client, added or moved from another (a new tracking
-- number included), is logged as its ring-to being set; one that leaves, removed or moved away, as
-- its ring-to being cleared. Neither is logged without a ring-to. Within one Client, a change of
-- the ring-to is logged before and after; the Facade phone's number alone is CallSling's, and
-- isn't.
create function public.log_ring_to_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE' and (old.client_id is distinct from new.client_id
    or old.tracking_number_id is distinct from new.tracking_number_id);
begin
  if (tg_op = 'DELETE' or moved) and old.ring_to is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (old.client_id, 'facade_phone_ring_tos', old.tracking_number_id, 'ring_to', 'changed',
        old.phone_number || ' → ' || old.ring_to, old.phone_number || ' → not set', who);
  end if;
  if (tg_op = 'INSERT' or moved) and new.ring_to is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'facade_phone_ring_tos', new.tracking_number_id, 'ring_to', 'changed',
        new.phone_number || ' → not set', new.phone_number || ' → ' || new.ring_to, who);
  elsif tg_op = 'UPDATE' and not moved and old.ring_to is distinct from new.ring_to then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'facade_phone_ring_tos', new.tracking_number_id, 'ring_to', 'changed',
        old.phone_number || ' → ' || coalesce(old.ring_to, 'not set'),
        new.phone_number || ' → ' || coalesce(new.ring_to, 'not set'), who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_ring_to_change() from public, anon, authenticated;
create trigger log_ring_to_change
  after insert or update or delete on public.facade_phone_ring_tos
  for each row execute function public.log_ring_to_change();
-- A truncate fires no row trigger, so it would go unlogged.
create trigger refuse_facade_phone_ring_tos_truncate
  before truncate on public.facade_phone_ring_tos
  for each statement execute function public.refuse_unlogged_config_change();

-- A phone number's digits without the US country code, so "+1 214 555 0100", as CallSling writes
-- numbers, is "(214) 555-0100" as staff type it. The browser compares the same way.
create function public.phone_digits(value text)
returns text
language sql immutable
set search_path = ''
as $$
  select regexp_replace(regexp_replace(value, '\D', '', 'g'), '^1(\d{10})$', '\1');
$$;
revoke all on function public.phone_digits(text) from public, anon, authenticated;

-- The Client a tracking number belongs to now, or null for none: the one its company is linked to,
-- that company being the numbers table's, else the one CallSling's newest read of the number lists
-- (CallSling's 0 is none). The config page follows a number's company the same way
-- (facadePhones, src/lib/contacts.ts).
create function public.facade_phone_client(number_id text)
returns uuid
language sql stable
set search_path = ''
as $$
  select co.client_id
    from public.callsling_companies co
    where co.company_id = coalesce(
      (select n.company_id from public.callsling_numbers n where n.tracking_number_id = number_id),
      (select nullif(nullif(btrim(a.payload ->> 'company_id'), ''), '0')
         from public.callsling_api_rows a
         where a.kind = 'tracking_number' and a.callsling_id = number_id
           and jsonb_typeof(a.payload) = 'object'
         order by a.read_at desc, a.stored_at desc
         limit 1));
$$;
revoke all on function public.facade_phone_client(text) from public, anon, authenticated;

-- Health's ring-to row (#102, story 32): failed while a ring-to number differs from every Own phone
-- of its Client, a Client with no Own phone yet having none to match; otherwise OK, a number not
-- set included. Its Client is the one its company is linked to now; a number linked to no Client
-- is no Client's Facade phone, so it isn't checked. The message names each that differs, by its
-- Client.
create function public.record_ring_to_health()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  set_count bigint;
  differing bigint;
  named text;
begin
  select count(*),
         count(*) filter (where not r.matches),
         string_agg(
           case when r.own_phones = 0 then
             format('%s''s %s rings %s, and %s has no Own phone yet.', r.client_name,
               r.phone_number, r.ring_to, r.client_name)
           else
             format('%s''s %s rings %s, not an Own phone.', r.client_name, r.phone_number,
               r.ring_to)
           end,
           ' ' order by r.client_name, r.phone_number
         ) filter (where not r.matches)
    into set_count, differing, named
    from (
      select c.name as client_name, n.phone_number, n.ring_to,
             (select count(*) from public.client_contacts o
                where o.client_id = c.id and o.kind = 'own_phone') as own_phones,
             exists (select 1 from public.client_contacts o
                where o.client_id = c.id and o.kind = 'own_phone'
                  and public.phone_digits(o.value) = public.phone_digits(n.ring_to)) as matches
        from public.facade_phone_ring_tos n
        join public.clients c on c.id = public.facade_phone_client(n.tracking_number_id)
        where n.ring_to is not null
    ) r;

  perform public.record_health(jsonb_build_array(jsonb_build_object(
    'system', 'callsling', 'key', 'ring-to',
    'status', case when differing > 0 then 'failed' else 'ok' end,
    'message', case
      when differing > 0 then format('%s of %s set %s: %s', differing, set_count,
        case when differing = 1 then 'differs' else 'differ' end, named)
      when set_count = 0 then 'No ring-to number is set yet.'
      else format('%s set, each matching an Own phone of its Client.', set_count)
    end)));
end;
$$;
revoke all on function public.record_ring_to_health() from public, anon, authenticated;
grant execute on function public.record_ring_to_health() to service_role;

-- The database's check (*_health_sync_cause.sql), which the 5-minute timer and "Check now" run,
-- now records the ring-to row too. The rest is unchanged.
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
  perform public.record_ring_to_health();
end;
$$;
