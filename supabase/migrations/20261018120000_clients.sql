-- Clients and their CallSling links (#27, #28; shape decided in #26, Stefan 2026-10-18). Clients
-- are the app's own records, seeded once below from CallSling's companies, then added and renamed
-- in the app. Each CallSling company is linked to one Client in the database, never by names in
-- code; a company with no link sends its Messages to Unassigned.
--
-- Anyone signed in reads and writes both tables (insert and update, no delete), since access
-- rules are deferred (Stefan, 2026-10-17, #12). The anon role gets nothing.

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  facade_email text,
  -- An open question about the Client, shown as a flag until it is settled.
  flag text,
  created_at timestamptz not null default now()
);
-- Names are unique as the app compares them, ignoring case and runs of spaces, which read as the
-- same Client (#29, Claude's call). The app checks first; this catches two people adding "Acme"
-- and "ACME" at once (review of #27, 2026-10-18). The app reads its 23505 as "already a Client
-- named ...".
create unique index clients_name_unique
  on public.clients (lower(btrim(regexp_replace(name, '\s+', ' ', 'g'))));
alter table public.clients enable row level security;
create policy "Signed-in users read Clients" on public.clients
  for select to authenticated using (true);
create policy "Signed-in users add Clients" on public.clients
  for insert to authenticated with check (true);
create policy "Signed-in users change Clients" on public.clients
  for update to authenticated using (true) with check (true);

-- Keyed by CallSling campaign ID, not company ID (Claude's call in #27): all 11 campaign IDs were
-- read from the portal on 2026-10-18, but only two company IDs are known. Each company has exactly
-- one campaign, so the link is the same either way (#26). A delivery carries both IDs, so
-- company_id is filled in as deliveries are read.
create table public.callsling_companies (
  campaign_id text primary key,
  campaign_name text not null,
  company_name text not null,
  company_id text,
  -- Empty is "Not assigned".
  client_id uuid references public.clients (id),
  created_at timestamptz not null default now()
);
alter table public.callsling_companies enable row level security;
create policy "Signed-in users read CallSling companies" on public.callsling_companies
  for select to authenticated using (true);
create policy "Signed-in users add CallSling companies" on public.callsling_companies
  for insert to authenticated with check (true);
create policy "Signed-in users change CallSling companies" on public.callsling_companies
  for update to authenticated using (true) with check (true);
create index callsling_companies_client_id on public.callsling_companies (client_id);

revoke all on public.clients, public.callsling_companies from public, anon, authenticated;
grant select, insert, update on public.clients, public.callsling_companies to authenticated;

-- The seed, from CallSling's portal on 2026-10-18 (#27). SVI Insurance Group has no campaign in
-- CallSling, so it is a Client with no CallSling company.
insert into public.clients (name, flag) values
  ('Anderson Plumbing', null),
  ('Art Electric & HVAC',
    'Two CallSling companies with this name ring different phones. One Client or two?'),
  ('Drainiacz', null),
  ('Flying Cow Roofing', null),
  ('Johns Roofing', null),
  ('Mobile Monkeys Garage', null),
  ('North Dallas Roofing', null),
  ('Nu Sunn', null),
  ('RoyalBully Agency', null),
  ('SVI Insurance Group', null),
  ('Trake Construction', null);

-- Both "Art Electric & HVAC" companies go to one Client, flagged above until Stefan settles it.
insert into public.callsling_companies
  (campaign_id, campaign_name, company_name, company_id, client_id)
select s.campaign_id, s.campaign_name, s.company_name, s.company_id, c.id
from (values
  ('13080964', 'Anderson Plumbing', 'Anderson Plumbing', null, 'Anderson Plumbing'),
  ('13082737', 'Art Electric & HVAC', 'Art Electric & HVAC', null, 'Art Electric & HVAC'),
  ('13082801', 'Art HVAC', 'Art Electric & HVAC', null, 'Art Electric & HVAC'),
  ('13082853', 'Drainiacz', 'Drainiacz', null, 'Drainiacz'),
  ('13082851', 'Johns Roofing', 'Johns Roofing', null, 'Johns Roofing'),
  ('13082399', 'Mobile Monkeys Garage', 'Mobile Monkeys Garage', null, 'Mobile Monkeys Garage'),
  ('13081252', 'North Dallas Roofing Camp', 'North Dallas Roofing', null, 'North Dallas Roofing'),
  ('13082339', 'Nu Sunn', 'Nu Sunn', null, 'Nu Sunn'),
  ('13074392', 'RoyalBully Agency', 'RoyalBully Agency', '36147', 'RoyalBully Agency'),
  ('13082681', 'Trake Construction', 'Trake Construction', null, 'Trake Construction'),
  ('13082531', 'WB Roofing', 'Flying Cow Roofing', null, 'Flying Cow Roofing')
) as s (campaign_id, campaign_name, company_name, company_id, client_name)
join public.clients c on c.name = s.client_name;
