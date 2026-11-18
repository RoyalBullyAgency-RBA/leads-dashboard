-- Where each Facade phone rings (#113, spec #102 stories 29-32). CallSling's API can neither read
-- nor set the number a tracking number rings (#7, #94), so staff type it on the Client's config
-- page. The browser compares it with the Client's Own phones (src/lib/contacts.ts), and the
-- database's 5-minute check records Health's ring-to row from it, with no CallSling request.
--
-- One row per tracking number in the numbers table, holding only where it rings. Which Client it
-- is is never stored here: a number is the Facade phone of the Client its company is linked to
-- now, which one view below says, and the config page, History and Health all read that view
-- (review of #152, F1, F3 and F4). So a number whose company is relinked keeps where it rings,
-- shown and checked at its new Client, and a change typed there is logged there. A number the
-- numbers table doesn't have yet (its trigger missed it, until the hourly fill-in finds it) has
-- no ring-to. Clearing a ring-to keeps the row with none, so the browser removes nothing.
--
-- Every change is in the Client's History (*_config_history.sql), written by a trigger as the
-- contacts' forwarding is. Signed-in users read and write it; access rules stay deferred (#12).
-- The anon role gets nothing.

create table public.facade_phone_ring_tos (
  -- CallSling's ID for the Facade phone, as the numbers table keeps it.
  tracking_number_id text primary key references public.callsling_numbers (tracking_number_id),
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
  insert (tracking_number_id, ring_to),
  update (tracking_number_id, ring_to)
  on public.facade_phone_ring_tos to authenticated;

-- Each Facade phone with the Client it is now and where it rings: every number in the numbers
-- table whose company is linked to a Client, by that link. The one place a ring-to's Client is
-- decided; the config page reads it (src/lib/contacts.ts), and History and Health below use it.
-- A number linked to no Client is no Client's Facade phone, so it isn't here. It reads as the
-- signed-in user, through each table's own policies.
create view public.facade_phone_ring_tos_by_client
with (security_invoker = true) as
  select n.tracking_number_id, co.client_id, n.phone_number, r.ring_to
    from public.callsling_numbers n
    join public.callsling_companies co on co.company_id = n.company_id
    left join public.facade_phone_ring_tos r on r.tracking_number_id = n.tracking_number_id
    where co.client_id is not null;
revoke all on public.facade_phone_ring_tos_by_client from public, anon, authenticated;
grant select on public.facade_phone_ring_tos_by_client to authenticated;

-- A ring-to number set, changed or cleared, as "+15550100801 → (214) 555-0100", "→ not set" when
-- there is none, in the History of the Client the number is at the time of the change, named by
-- the numbers table's phone number. A row added with a ring-to is logged as set, one removed as
-- cleared, and one given another tracking number as cleared on the old number and set on the new;
-- neither is logged without a ring-to. A change of the ring-to is logged before and after. A
-- number linked to no Client has no History to log in, and no config page shows it. A number's
-- phone number or company changing is CallSling's, and the company's link is logged as its own.
create function public.log_ring_to_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE'
    and old.tracking_number_id is distinct from new.tracking_number_id;
  old_client uuid;
  old_phone text;
  new_client uuid;
  new_phone text;
begin
  if tg_op <> 'INSERT' then
    select v.client_id, v.phone_number into old_client, old_phone
      from public.facade_phone_ring_tos_by_client v
      where v.tracking_number_id = old.tracking_number_id;
  end if;
  if tg_op <> 'DELETE' then
    select v.client_id, v.phone_number into new_client, new_phone
      from public.facade_phone_ring_tos_by_client v
      where v.tracking_number_id = new.tracking_number_id;
  end if;
  if (tg_op = 'DELETE' or moved) and old.ring_to is not null and old_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (old_client, 'facade_phone_ring_tos', old.tracking_number_id, 'ring_to', 'changed',
        old_phone || ' → ' || old.ring_to, old_phone || ' → not set', who);
  end if;
  if (tg_op = 'INSERT' or moved) and new.ring_to is not null and new_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new_client, 'facade_phone_ring_tos', new.tracking_number_id, 'ring_to', 'changed',
        new_phone || ' → not set', new_phone || ' → ' || new.ring_to, who);
  elsif tg_op = 'UPDATE' and not moved and old.ring_to is distinct from new.ring_to
      and new_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new_client, 'facade_phone_ring_tos', new.tracking_number_id, 'ring_to', 'changed',
        new_phone || ' → ' || coalesce(old.ring_to, 'not set'),
        new_phone || ' → ' || coalesce(new.ring_to, 'not set'), who);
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

-- Health's ring-to row (#102, story 32): failed while a ring-to number differs from every Own phone
-- of its Client, a Client with no Own phone yet having none to match; otherwise OK, a number not
-- set included. Its Client is the one the view above gives, as on the config page; a number linked
-- to no Client is no Client's Facade phone, so it isn't checked. The message names each that
-- differs, by its Client.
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
        from public.facade_phone_ring_tos_by_client n
        join public.clients c on c.id = n.client_id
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
