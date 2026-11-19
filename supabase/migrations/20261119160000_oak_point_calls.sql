-- Oak Point HVAC's 2025 calls (#225, #224). reports.royalbully.com kept Oak Point's calls as
-- CallSling's API returned them, from 2025-01-05, long before the app's history copy (#65). A copy
-- of that table is loaded here as CallSling API call rows, under a feed of its own,
-- 'oak-point-copy': it was read by that app, on 2025-12-02, not by ours. Its rows were kept there
-- as jsonb, so each row's body is its JSON re-serialised, not the bytes CallSling sent.
--
-- 1. callsling_api_rows takes the new feed.
-- 2. store_new_callsling_calls stores a copy's calls, skipping every call whose CallSling ID the
--    app already holds in any form: an API row under any feed, or a webhook delivery.
--    store_callsling_api_rows would keep a held call again as a new version, its body differing
--    only in key order. Loading again, or in chunks, stores 0.
--    It is the service role's alone; the load is a one-off step after the merge.
-- 3. A tracking number's company decides which Client its calls go to, so a number given a
--    company, or taken off one, is logged in the History of the Client that company is linked to,
--    however it was written. Until now only CallSling's data set it and nothing logged it; Oak
--    Point's four numbers had no company, so their calls waited in Unassigned.

alter table public.callsling_api_rows drop constraint callsling_api_rows_feed_check;
alter table public.callsling_api_rows add constraint callsling_api_rows_feed_check
  check (feed in ('history', 'sync', 'oak-point-copy'));

-- Stores each row of `rows` (a JSON array of {kind, callsling_id, feed, read_at, body, payload},
-- as store_callsling_api_rows takes) unless the app already holds a call with its CallSling ID, in
-- any form, as the app reads it (`call:<id>`): an API row under any feed, a webhook delivery whose
-- call has that call_id, or a row earlier in this load. Every row must be a call with an ID, or
-- nothing is stored. Writers take turns with store_callsling_api_rows, so a sync storing the same
-- call meanwhile can't make two. Returns how many were stored.
create function public.store_new_callsling_calls(rows jsonb)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  stored integer;
begin
  perform pg_advisory_xact_lock(hashtext('public.callsling_api_rows'));
  if exists (
    select 1 from jsonb_to_recordset(rows) as x(kind text, callsling_id text)
    where x.kind is distinct from 'call' or nullif(btrim(x.callsling_id), '') is null
  ) then
    raise exception 'Only calls with a CallSling ID are loaded this way: nothing was stored';
  end if;
  with incoming as (
    select distinct on (btrim(e.r ->> 'callsling_id'))
        btrim(e.r ->> 'callsling_id') as callsling_id, e.r ->> 'feed' as feed,
        (e.r ->> 'read_at')::timestamptz as read_at, e.r ->> 'body' as body,
        e.r -> 'payload' as payload
      from jsonb_array_elements(rows) with ordinality as e(r, n)
      order by btrim(e.r ->> 'callsling_id'), e.n
  ), stored_rows as (
    insert into public.callsling_api_rows (kind, callsling_id, feed, read_at, body, payload)
      select 'call', i.callsling_id, i.feed, i.read_at, i.body, i.payload
        from incoming i
        where not exists (
            select 1 from public.callsling_api_rows v
            where v.kind = 'call' and v.callsling_id = i.callsling_id
          )
          and not exists (
            select 1 from public.callsling_deliveries d
            where btrim(d.payload #>> '{call,call_id}') = i.callsling_id
          )
      returning 1
  )
  select count(*)::integer into stored from stored_rows;
  return stored;
end;
$$;
revoke all on function public.store_new_callsling_calls(jsonb) from public, anon, authenticated;
grant execute on function public.store_new_callsling_calls(jsonb) to service_role;

-- A number arriving at a company linked to a Client is logged there as added, by its phone number
-- and ID ("+15550000601 (Number 20170334)"); one leaving it, as removed. A number's phone number
-- or Source label changing isn't logged here.
create function public.log_callsling_number_company_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  old_client uuid;
  new_client uuid;
begin
  if tg_op = 'UPDATE' and old.company_id is not distinct from new.company_id
      and old.tracking_number_id is not distinct from new.tracking_number_id then
    return null;
  end if;
  if tg_op <> 'INSERT' and old.company_id is not null then
    select c.client_id into old_client
      from public.callsling_companies c where c.company_id = old.company_id;
  end if;
  if tg_op <> 'DELETE' and new.company_id is not null then
    select c.client_id into new_client
      from public.callsling_companies c where c.company_id = new.company_id;
  end if;
  if old_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old_client, 'callsling_numbers', old.tracking_number_id, 'callsling_number',
        'removed', old.phone_number || ' (Number ' || old.tracking_number_id || ')', who);
  end if;
  if new_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new_client, 'callsling_numbers', new.tracking_number_id, 'callsling_number',
        'added', new.phone_number || ' (Number ' || new.tracking_number_id || ')', who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_callsling_number_company_change() from public, anon, authenticated;
create trigger log_callsling_number_company_change
  after insert or update or delete on public.callsling_numbers
  for each row execute function public.log_callsling_number_company_change();
-- A truncate fires no row trigger, so it would go unlogged.
create trigger refuse_callsling_numbers_truncate
  before truncate on public.callsling_numbers
  for each statement execute function public.refuse_unlogged_config_change();
