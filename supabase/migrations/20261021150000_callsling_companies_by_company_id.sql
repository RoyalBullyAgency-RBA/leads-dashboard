-- CallSling companies keyed by CallSling's company ID, not campaign ID (#67, spec #64). API calls
-- carry a tracking number but no campaign or company, and a tracking number names its company, so
-- a call finds its Client through tracking number -> company -> Client. Webhook calls name their
-- company too, so they keep landing where they did.
--
-- The data below is CallSling's own, from the history copy of 2026-10-20 (#65): `all-companies`,
-- each with the campaign `all-campaigns` names for it, and `tracking-numbers`, Active and
-- Inactive. Inactive campaigns name company 0, so those companies have no campaign here, and
-- their numbers no company.
--
-- Existing rows get their company ID by campaign ID, not by name (Claude's call, #67): the two
-- "Art Electric & HVAC" companies share a name. All 11 rows matched on 2026-10-21; a row that
-- doesn't stops the migration rather than being keyed by a guess. Each row keeps its Client.

create temporary table callsling_history_companies (
  company_id text primary key,
  company_name text not null,
  campaign_id text,
  campaign_name text
);
insert into callsling_history_companies values
  ('42140', 'Anderson Plumbing', '13080964', 'Anderson Plumbing'),
  ('43605', 'Art Electric & HVAC', '13082801', 'Art HVAC'),
  ('43545', 'Art Electric & HVAC', '13082737', 'Art Electric & HVAC'),
  ('39067', 'Dallas Metro Mechanic', null, null),
  ('43639', 'Drainiacz', '13082853', 'Drainiacz'),
  ('41380', 'Eds Landscaping', null, null),
  ('40924', 'Equal Heat and Air', null, null),
  ('43373', 'Flying Cow Roofing', '13082531', 'WB Roofing'),
  ('40649', 'Giovannis Designs', null, null),
  ('41032', 'Giovannis Designs', null, null),
  ('43637', 'Johns Roofing', '13082851', 'Johns Roofing'),
  ('43290', 'Junk of America', null, null),
  ('43260', 'Mobile Monkeys Garage', '13082399', 'Mobile Monkeys Garage'),
  ('42393', 'North Dallas Roofing', '13081252', 'North Dallas Roofing Camp'),
  ('43220', 'Nu Sunn', '13082339', 'Nu Sunn'),
  ('41994', 'Oak Point HVAC', null, null),
  ('36527', 'Prolific Powerwashing', null, null),
  ('36147', 'RoyalBully Agency', '13074392', 'RoyalBully Agency'),
  ('43132', 'SVl Insurance Group', null, null),
  ('38639', 'The Drain Man Plus', null, null),
  ('43497', 'Trake Construction', '13082681', 'Trake Construction'),
  ('37754', 'TrinityHearing.com', null, null),
  ('42515', 'True Quality Roofing', null, null);

update public.callsling_companies c
  set company_id = h.company_id
  from callsling_history_companies h
  where h.campaign_id = c.campaign_id
    and c.company_id is null;

do $$
begin
  if exists (
    select 1 from public.callsling_companies c
    left join callsling_history_companies h on h.campaign_id = c.campaign_id
    where c.company_id is null or c.company_id is distinct from coalesce(h.company_id, c.company_id)
  ) then
    raise exception 'A CallSling company row has no company ID, or one its campaign contradicts';
  end if;
end;
$$;

-- The company ID becomes the key. The campaign stays as a label: the one CallSling last named for
-- the company, empty when it names none.
alter table public.callsling_companies drop constraint callsling_companies_pkey;
alter table public.callsling_companies
  alter column company_id set not null,
  alter column campaign_id drop not null,
  alter column campaign_name drop not null,
  add primary key (company_id);

-- Companies CallSling lists that the app lacks, as Not assigned.
insert into public.callsling_companies (company_id, company_name, campaign_id, campaign_name)
select company_id, company_name, campaign_id, campaign_name from callsling_history_companies
on conflict (company_id) do nothing;

drop table callsling_history_companies;

-- The company-ID trigger (#30) filled company_id by campaign from deliveries. Every row now has
-- one as its key, so it has nothing left to do.
drop trigger record_callsling_company_id on public.callsling_deliveries;
drop function public.record_callsling_company_id();

-- Each tracking number records its company: empty for one whose campaign names no company. Only
-- CallSling's data sets it; the Client a company is linked to is set on the CallSling page alone.
alter table public.callsling_numbers add column company_id text;

insert into public.callsling_numbers (tracking_number_id, phone_number, company_id) values
  ('20163432', '+12144804774', '36147'),
  ('20163849', '+12143198955', null),
  ('20165050', '+19728469992', '36147'),
  ('20165055', '+19728856222', '36147'),
  ('20165380', '+12144169392', '36147'),
  ('20166318', '+19727825966', null),
  ('20166613', '+12146995510', null),
  ('20166797', '+12143025586', null),
  ('20168933', '+19729053864', null),
  ('20168934', '+19725217966', null),
  ('20169000', '+14699405151', '36147'),
  ('20169135', '+14699603773', null),
  ('20169142', '+19728958558', null),
  ('20169143', '+14698128699', null),
  ('20169149', '+14698847717', null),
  ('20169548', '+18664073030', null),
  ('20170334', '+14696984637', null),
  ('20170445', '+14694614464', '36147'),
  ('20170446', '+14696612269', '36147'),
  ('20170525', '+14696984469', '42140'),
  ('20170912', '+14698046924', null),
  ('20170926', '+14696995731', '42393'),
  ('20171088', '+14692963118', null),
  ('20171220', '+19727825405', null),
  ('20171221', '+19727369392', null),
  ('20172041', '+19728539947', null),
  ('20172074', '+14694219671', '42140'),
  ('20172075', '+14696064671', '42140'),
  ('20172118', '+14693315256', null),
  ('20172141', '+12242919122', null),
  ('20172263', '+19722759989', '43220'),
  ('20172329', '+14699624080', '43260'),
  ('20172330', '+14694301617', '43260'),
  ('20172384', '+14698403161', null),
  ('20172385', '+14694442120', null),
  ('20172534', '+14699020727', '43373'),
  ('20172535', '+14692087444', '43373'),
  ('20172736', '+19724275294', '43497'),
  ('20172815', '+18886438020', '43545'),
  ('20172880', '+19452983335', '42393'),
  ('20172885', '+14696984304', '43605'),
  ('20172944', '+14695475435', '43637'),
  ('20172946', '+14694092082', '43639')
on conflict (tracking_number_id) do update
  set company_id = excluded.company_id
  where public.callsling_numbers.company_id is null;

-- A number's delivery now records its company too: a new number's row gets it, and a row without
-- one (added when its Source label was saved, say) is given it, as the company-ID trigger did for
-- companies (*_callsling_company_id_never_waits.sql). A company already recorded is never
-- overwritten. Otherwise as before (*_callsling_numbers.sql): only a row it can lock at once is
-- changed, and a failure is only logged, never refusing the delivery.
create or replace function public.record_callsling_number()
returns trigger
language plpgsql security definer
set search_path = ''
set lock_timeout = '100ms'
as $$
declare
  seen_number_id text;
  seen_phone_number text;
  seen_company_id text;
begin
  -- Read inside the block, so the handler below covers it too.
  seen_number_id := nullif(btrim(new.payload #>> '{call,tracking_number_id}'), '');
  seen_phone_number := nullif(btrim(new.payload #>> '{call,tracking_phone_number}'), '');
  seen_company_id := nullif(nullif(btrim(new.payload #>> '{call,company,company_id}'), ''), '0');
  if seen_number_id is not null and seen_phone_number is not null
    and not exists (
      select 1 from public.callsling_numbers n where n.tracking_number_id = seen_number_id
    ) then
    insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
      values (seen_number_id, seen_phone_number, seen_company_id)
      on conflict (tracking_number_id) do nothing;
  elsif seen_number_id is not null and seen_company_id is not null then
    update public.callsling_numbers n
      set company_id = seen_company_id
      where n.tracking_number_id in (
          select l.tracking_number_id
          from public.callsling_numbers l
          where l.tracking_number_id = seen_number_id
            and l.company_id is null
          for update skip locked
        )
        and n.company_id is null;
  end if;
  return null;
-- A delivery is the record and must never be refused over this, so a failure is only logged.
exception when others then
  raise warning 'Could not record the CallSling number of delivery %: %', new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.record_callsling_number() from public, anon, authenticated;
