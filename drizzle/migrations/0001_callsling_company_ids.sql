-- Records each CallSling company's ID once a delivery reveals it (#30). Companies are keyed by
-- campaign ID because only two company IDs were known when they were seeded (Claude's call in
-- #27), and every call delivery carries both. This happens in the database, as the webhook stores
-- a delivery, rather than in the browser, so the ID is recorded whether or not anyone has the app
-- open, and no page load writes to the table (Claude's call, 2026-10-18).
--
-- Only an empty company_id is filled in: an ID already recorded, seeded or not, is never
-- overwritten by a delivery. A delivery that isn't a call, or doesn't carry both IDs, changes
-- nothing; a campaign the table doesn't have yet gets its row when it is linked on the CallSling
-- page, with the company ID from its delivery.

create function public.record_callsling_company_id()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  seen_campaign_id text;
  seen_company_id text;
begin
  -- Read inside the block, so the handler below covers it too.
  seen_campaign_id := nullif(btrim(new.payload #>> '{call,campaign,campaign_id}'), '');
  seen_company_id := nullif(btrim(new.payload #>> '{call,company,company_id}'), '');
  if seen_campaign_id is not null and seen_company_id is not null then
    update public.callsling_companies c
      set company_id = seen_company_id
      where c.campaign_id = seen_campaign_id
        and c.company_id is null;
  end if;
  return null;
-- A delivery is the record and must never be refused over this, so a failure is only logged.
exception when others then
  raise warning 'Could not record the CallSling company ID of delivery %: %', new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.record_callsling_company_id() from public, anon, authenticated;

create trigger record_callsling_company_id
  after insert on public.callsling_deliveries
  for each row execute function public.record_callsling_company_id();

-- Once, from the deliveries already stored: each campaign's company ID from its newest call.
update public.callsling_companies c
  set company_id = seen.company_id
  from (
    select distinct on (campaign_id) campaign_id, company_id
    from (
      select
        nullif(btrim(d.payload #>> '{call,campaign,campaign_id}'), '') as campaign_id,
        nullif(btrim(d.payload #>> '{call,company,company_id}'), '') as company_id,
        d.received_at
      from public.callsling_deliveries d
    ) ids
    where campaign_id is not null and company_id is not null
    order by campaign_id, received_at desc
  ) seen
  where c.campaign_id = seen.campaign_id
    and c.company_id is null;
