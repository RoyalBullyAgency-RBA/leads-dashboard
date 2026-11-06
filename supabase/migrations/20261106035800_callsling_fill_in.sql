-- CallSling numbers and companies: a missed record is filled in later (#157, from the reviews of
-- #33 and #85).
--
-- 1. A tracking number's company is added as Not assigned (spec #64: "Companies that
--    all-companies or a tracking number names but the app lacks are added as Not assigned").
--    *_callsling_sync.sql stored the number with its company ID but never added the company. A
--    tracking-number row names its company by ID alone, so the company takes the name CallSling's
--    company list last gave it, else the one the newest delivery gives it, else "Company <ID>"
--    until the list names it.
-- 2. The triggers that record numbers and companies never refuse a delivery or an API row, so
--    they swallow their errors, and what they missed stayed missing: the next read of an API row
--    is skipped as unchanged, and a delivery's number lost to a lock timeout came back only with
--    another delivery. The fill-in below finds them again in the stored deliveries and API rows.
--    It runs once here and then hourly (*_callsling_fill_in_timer.sql).
--
-- Nothing recorded is overwritten: a number's company ID, phone number or Source label, a
-- company's name or the Client it is linked to. A number with no company is given one, as the
-- triggers do, and a stand-in name gives way to CallSling's.

-- The best name known for a company: CallSling's company list, else the newest delivery naming
-- it, else a stand-in.
create function public.callsling_company_name(company text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(btrim(r.payload ->> 'company_name'), '')
       from public.callsling_api_rows r
       where r.kind = 'company' and r.callsling_id = company
         and nullif(btrim(r.payload ->> 'company_name'), '') is not null
       order by r.read_at desc, r.stored_at desc
       limit 1),
    (select nullif(btrim(d.payload #>> '{call,company,company_name}'), '')
       from public.callsling_deliveries d
       where btrim(d.payload #>> '{call,company,company_id}') = company
         and nullif(btrim(d.payload #>> '{call,company,company_name}'), '') is not null
       order by d.received_at desc
       limit 1),
    'Company ' || company
  );
$$;
revoke all on function public.callsling_company_name(text) from public, anon, authenticated;

-- As *_callsling_sync.sql, with the tracking number's company added, and a company list row
-- replacing a stand-in name.
create or replace function public.record_callsling_api_number_or_company()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  seen_company_id text;
  seen_company_name text;
  seen_number_id text;
  seen_phone_number text;
begin
  -- Read inside the block, so the handler below covers it too. Company 0 is CallSling's "none".
  seen_company_id := nullif(nullif(btrim(new.payload ->> 'company_id'), ''), '0');
  if new.kind = 'company' then
    seen_company_name := nullif(btrim(new.payload ->> 'company_name'), '');
    if seen_company_id is not null and seen_company_name is not null then
      insert into public.callsling_companies (company_id, company_name)
        values (seen_company_id, seen_company_name)
        on conflict (company_id) do update
          set company_name = excluded.company_name
          where public.callsling_companies.company_name
            = 'Company ' || public.callsling_companies.company_id;
    end if;
  elsif new.kind = 'tracking_number' then
    if seen_company_id is not null then
      insert into public.callsling_companies (company_id, company_name)
        values (seen_company_id, public.callsling_company_name(seen_company_id))
        on conflict (company_id) do nothing;
    end if;
    seen_number_id := nullif(btrim(new.payload ->> 'tracking_number_id'), '');
    seen_phone_number := nullif(btrim(new.payload ->> 'tracking_phone_number'), '');
    if seen_number_id is not null and seen_phone_number is not null then
      insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
        values (seen_number_id, seen_phone_number, seen_company_id)
        on conflict (tracking_number_id) do update
          set company_id = excluded.company_id
          where public.callsling_numbers.company_id is null and excluded.company_id is not null;
    end if;
  end if;
  return null;
exception when others then
  raise warning 'Could not record the CallSling % of API row %: %', new.kind, new.id, sqlerrm;
  return null;
end;
$$;

-- Replays every write the two triggers make, for the rows whose trigger missed it: each company
-- CallSling's list or a tracking number names, each number a tracking-number row or a delivery
-- names with its phone number, and the company each would give a number that has none. The
-- newest row decides; CallSling's list comes before the deliveries, as it is the newer record of
-- a number's company. Returns how many rows it added or filled in, so a run that finds nothing
-- returns 0.
create function public.fill_in_callsling_numbers_and_companies()
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  filled integer := 0;
  changed integer;
begin
  insert into public.callsling_companies (company_id, company_name)
  select distinct on (c.company_id) c.company_id, c.company_name
  from (
    select nullif(nullif(btrim(r.payload ->> 'company_id'), ''), '0') as company_id,
      nullif(btrim(r.payload ->> 'company_name'), '') as company_name, r.read_at, r.stored_at
    from public.callsling_api_rows r
    where r.kind = 'company'
  ) c
  where c.company_id is not null and c.company_name is not null
  order by c.company_id, c.read_at desc, c.stored_at desc
  on conflict (company_id) do nothing;
  get diagnostics changed = row_count;
  filled := filled + changed;

  insert into public.callsling_companies (company_id, company_name)
  select c.company_id, public.callsling_company_name(c.company_id)
  from (
    select distinct nullif(nullif(btrim(r.payload ->> 'company_id'), ''), '0') as company_id
    from public.callsling_api_rows r
    where r.kind = 'tracking_number'
  ) c
  where c.company_id is not null
  on conflict (company_id) do nothing;
  get diagnostics changed = row_count;
  filled := filled + changed;

  update public.callsling_companies c
    set company_name = public.callsling_company_name(c.company_id)
    where c.company_name = 'Company ' || c.company_id
      and public.callsling_company_name(c.company_id) <> c.company_name;
  get diagnostics changed = row_count;
  filled := filled + changed;

  -- A number each trigger would have added: one a tracking-number row or a delivery names with
  -- its phone number, by the newest such row.
  insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
  select distinct on (n.number_id) n.number_id, n.phone_number, n.company_id
  from (
    select nullif(btrim(r.payload ->> 'tracking_number_id'), '') as number_id,
      nullif(btrim(r.payload ->> 'tracking_phone_number'), '') as phone_number,
      nullif(nullif(btrim(r.payload ->> 'company_id'), ''), '0') as company_id,
      r.read_at, r.stored_at
    from public.callsling_api_rows r
    where r.kind = 'tracking_number'
  ) n
  where n.number_id is not null and n.phone_number is not null
  order by n.number_id, n.read_at desc, n.stored_at desc
  on conflict (tracking_number_id) do nothing;
  get diagnostics changed = row_count;
  filled := filled + changed;

  insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
  select distinct on (n.number_id) n.number_id, n.phone_number, n.company_id
  from (
    select nullif(btrim(d.payload #>> '{call,tracking_number_id}'), '') as number_id,
      nullif(btrim(d.payload #>> '{call,tracking_phone_number}'), '') as phone_number,
      nullif(nullif(btrim(d.payload #>> '{call,company,company_id}'), ''), '0') as company_id,
      d.received_at
    from public.callsling_deliveries d
  ) n
  where n.number_id is not null and n.phone_number is not null
  order by n.number_id, n.received_at desc
  on conflict (tracking_number_id) do nothing;
  get diagnostics changed = row_count;
  filled := filled + changed;

  -- A company each trigger would have given a number that has none: the newest row naming one,
  -- even when a newer row names none. A tracking-number row counts only with its phone number, as
  -- the sync's trigger needs it; a delivery counts without, as the webhook's trigger doesn't.
  update public.callsling_numbers n
    set company_id = seen.company_id
    from (
      select distinct on (s.number_id) s.number_id, s.company_id
      from (
        select nullif(btrim(r.payload ->> 'tracking_number_id'), '') as number_id,
          nullif(nullif(btrim(r.payload ->> 'company_id'), ''), '0') as company_id,
          r.read_at, r.stored_at
        from public.callsling_api_rows r
        where r.kind = 'tracking_number'
          and nullif(btrim(r.payload ->> 'tracking_phone_number'), '') is not null
      ) s
      where s.number_id is not null and s.company_id is not null
      order by s.number_id, s.read_at desc, s.stored_at desc
    ) seen
    where n.tracking_number_id = seen.number_id and n.company_id is null;
  get diagnostics changed = row_count;
  filled := filled + changed;

  update public.callsling_numbers n
    set company_id = seen.company_id
    from (
      select distinct on (s.number_id) s.number_id, s.company_id
      from (
        select nullif(btrim(d.payload #>> '{call,tracking_number_id}'), '') as number_id,
          nullif(nullif(btrim(d.payload #>> '{call,company,company_id}'), ''), '0') as company_id,
          d.received_at
        from public.callsling_deliveries d
      ) s
      where s.number_id is not null and s.company_id is not null
      order by s.number_id, s.received_at desc
    ) seen
    where n.tracking_number_id = seen.number_id and n.company_id is null;
  get diagnostics changed = row_count;
  filled := filled + changed;

  return filled;
end;
$$;
revoke all on function public.fill_in_callsling_numbers_and_companies()
  from public, anon, authenticated;

-- What was missed before today.
select public.fill_in_callsling_numbers_and_companies();
