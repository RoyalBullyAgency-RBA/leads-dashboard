-- Oak Point HVAC's 2025 calls (#225, #224). reports.royalbully.com kept Oak Point's calls as
-- CallSling's API returned them, from 2025-01-05, long before the app's history copy (#65). A copy
-- of that table is loaded here as CallSling API call rows, under a feed of its own,
-- 'oak-point-copy': it was read by that app, on 2025-12-02, not by ours. Its rows were kept there
-- as jsonb, so each row's body is its JSON re-serialised, not the bytes CallSling sent.
--
-- 1. callsling_api_rows takes the new feed.
-- 2. store_new_callsling_calls stores a copy's calls, skipping every call the app already shows
--    as a Message: from an API row under any feed, or a webhook delivery, as the app reads them.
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

-- What the app reads a call payload as (src/lib/messages.ts): the call ID it shows the call's
-- Message under, or null when it lists the payload as unread. A held call is one the app shows,
-- so an unread delivery or API row holds nothing. src/test/fixtures/call-reads.json has the cases,
-- run through both these and the app's reader, so the two can't drift apart unnoticed.
-- Text trimmed as JavaScript's trim() trims it, or null when nothing is left: every ECMAScript
-- whitespace and line terminator (tab, LF, VT, FF, CR, space, U+00A0, U+1680, U+2000 to U+200A,
-- U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF), not only the spaces btrim takes or the ASCII
-- ones a regex's \s matches. Every blank test below goes through it, so a name the app reads as
-- blank is blank here too (review 3 of #239, F4).
create function public.callsling_trimmed(value text)
returns text
language sql immutable
set search_path = ''
as $$
  select nullif(regexp_replace(regexp_replace(value,
    '^[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ''),
    '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', ''), '')
$$;
-- idOf: a number, or text not blank, trimmed.
create function public.callsling_id_of(value jsonb)
returns text
language sql immutable
set search_path = ''
as $$
  select case jsonb_typeof(value)
    when 'number' then value #>> '{}'
    when 'string' then public.callsling_trimmed(value #>> '{}')
  end
$$;
-- text: text not blank, trimmed.
create function public.callsling_text_of(value jsonb)
returns text
language sql immutable
set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'string'
    then public.callsling_trimmed(value #>> '{}') end
$$;
-- readDelivery: a call with an ID, a company and a campaign, each with an ID and a name.
create function public.callsling_delivery_call_id(payload jsonb)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(payload -> 'call') = 'object'
      and jsonb_typeof(payload #> '{call,company}') = 'object'
      and public.callsling_id_of(payload #> '{call,company,company_id}') is not null
      and public.callsling_text_of(payload #> '{call,company,company_name}') is not null
      and jsonb_typeof(payload #> '{call,campaign}') = 'object'
      and public.callsling_id_of(payload #> '{call,campaign,campaign_id}') is not null
      and public.callsling_text_of(payload #> '{call,campaign,campaign_name}') is not null
    then public.callsling_id_of(payload #> '{call,call_id}')
  end
$$;
-- readApiCall: a call with an ID.
create function public.callsling_api_call_id(payload jsonb)
returns text
language sql immutable
set search_path = ''
as $$
  select case when jsonb_typeof(payload) = 'object'
    then public.callsling_id_of(payload -> 'call_id') end
$$;
revoke all on function public.callsling_trimmed(text), public.callsling_id_of(jsonb),
  public.callsling_text_of(jsonb), public.callsling_delivery_call_id(jsonb),
  public.callsling_api_call_id(jsonb)
  from public, anon, authenticated;

-- Stores each row of `rows` (a JSON array of {kind, callsling_id, feed, read_at, body, payload},
-- as store_callsling_api_rows takes) unless the app already shows a call with its ID, as it reads
-- them: from an API row under any feed, a webhook delivery, or a row earlier in this load. Every
-- row must be a call whose payload the app reads under its callsling_id, or nothing is stored.
-- Writers take turns with store_callsling_api_rows, so a sync storing the same call meanwhile
-- can't make two. Returns how many were stored.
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
    select 1 from jsonb_array_elements(rows) as e(r)
    where e.r ->> 'kind' is distinct from 'call'
      or public.callsling_api_call_id(e.r -> 'payload') is null
      or public.callsling_api_call_id(e.r -> 'payload')
        is distinct from public.callsling_trimmed(e.r ->> 'callsling_id')
  ) then
    raise exception 'Only calls the app reads under their CallSling ID are loaded this way: nothing was stored';
  end if;
  with held as (
    select public.callsling_api_call_id(v.payload) as call_id
      from public.callsling_api_rows v where v.kind = 'call'
    union
    select public.callsling_delivery_call_id(d.payload) from public.callsling_deliveries d
  ), incoming as (
    select distinct on (public.callsling_trimmed(e.r ->> 'callsling_id'))
        public.callsling_trimmed(e.r ->> 'callsling_id') as callsling_id, e.r ->> 'feed' as feed,
        (e.r ->> 'read_at')::timestamptz as read_at, e.r ->> 'body' as body,
        e.r -> 'payload' as payload
      from jsonb_array_elements(rows) with ordinality as e(r, n)
      order by public.callsling_trimmed(e.r ->> 'callsling_id'), e.n
  ), stored_rows as (
    insert into public.callsling_api_rows (kind, callsling_id, feed, read_at, body, payload)
      select 'call', i.callsling_id, i.feed, i.read_at, i.body, i.payload
        from incoming i
        where not exists (select 1 from held h where h.call_id = i.callsling_id)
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
