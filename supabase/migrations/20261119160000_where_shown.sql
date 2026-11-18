-- Where a Facade phone is shown is its Source (#112, spec #102 stories 24-28, Source decision of
-- 2026-10-24).
--
-- One table holds where each Facade phone is shown (a later ticket adds the Facade emails): a
-- Client site, with its domain; the Google Business Profile; an ad; social media; or somewhere
-- else, named in its note. Any entry may carry a free note. A number's Source is its entries: one
-- credits its Messages to that place, several to all of them together, none leaves the number
-- standing for itself. The app works that out, and the two flags (shown in two places, on another
-- Client's site), which warn and are never stored.
--
-- The Source labels typed on the CallSling page (#32) move in as somewhere else, named as the
-- label was, so every Source a Client's view filters by stays. Live on 2026-11-05 no number had a
-- label. The label column goes, and the browser no longer writes the numbers: the sync and the
-- deliveries' trigger add their rows.
--
-- Signed-in users add, change and remove entries on a Client's config page. Access rules stay
-- deferred (#12). Every change is in the number's Client's History (*_config_history.sql): an
-- entry arriving at a number, added or moved from another, is logged with its place; one leaving
-- with its place in its removal; a change of place before and after. A number's Client is its
-- CallSling company's; an entry for a number no Client has is nobody's config and isn't logged, nor
-- is a number moving to another company, which is CallSling's to say. A Client-site domain removed
-- is first cleared from each entry that names it, so that change is logged with the domain's name.
-- A truncate is refused.
--
-- The config page lists a number from CallSling's stored data even when the numbers table lacks
-- it, or holds it without a company, since the triggers that record it are best effort (#157). So
-- before an entry is saved on such a number, the number is recorded from that same data, as those
-- triggers would have: the entry can be saved, and is filed under the Client the page shows it
-- under, for good (review 1 of #162).

create table public.where_shown (
  id uuid primary key default gen_random_uuid(),
  tracking_number_id text not null references public.callsling_numbers (tracking_number_id),
  kind text not null
    check (kind in ('client_site', 'google_business_profile', 'ad', 'social_media', 'other')),
  -- The Client site's domain, any Client's, so one on another Client's site can be flagged.
  domain_id uuid references public.client_domains (id),
  note text check (note is null or btrim(note) <> ''),
  created_at timestamptz not null default now(),
  check (domain_id is null or kind = 'client_site'),
  check (kind <> 'other' or note is not null)
);
create index where_shown_number on public.where_shown (tracking_number_id);
create index where_shown_domain on public.where_shown (domain_id);
alter table public.where_shown enable row level security;
create policy "Signed-in users read where numbers are shown" on public.where_shown
  for select to authenticated using (true);
create policy "Signed-in users add where numbers are shown" on public.where_shown
  for insert to authenticated with check (true);
create policy "Signed-in users change where numbers are shown" on public.where_shown
  for update to authenticated using (true) with check (true);
create policy "Signed-in users remove where numbers are shown" on public.where_shown
  for delete to authenticated using (true);
revoke all on public.where_shown from public, anon, authenticated;
grant select, delete on public.where_shown to authenticated;
grant insert (tracking_number_id, kind, domain_id, note), update (kind, domain_id, note)
  on public.where_shown to authenticated;

-- How History says an entry: the number and its place, "+12145550100 (Client site flyingcow.com:
-- header)", or somewhere else with its name, "+12145550100 (Somewhere else: Van wrap)", so no two
-- places read alike.
create function public.where_shown_text(number_id text, kind text, domain_id uuid, note text)
returns text
language sql stable
set search_path = ''
as $$
  select (select n.phone_number from public.callsling_numbers n
      where n.tracking_number_id = number_id)
    || ' (' || case kind when 'other' then 'Somewhere else: ' || note else
      case kind when 'client_site' then 'Client site'
        when 'google_business_profile' then 'Google Business Profile' when 'ad' then 'Ad'
        else 'Social media' end
      || coalesce(' ' || (select d.name from public.client_domains d where d.id = domain_id), '')
      || coalesce(': ' || note, '') end || ')'
$$;
-- The Client a number is its company's; null for none.
create function public.client_of_number(number_id text)
returns uuid
language sql stable
set search_path = ''
as $$
  select c.client_id from public.callsling_numbers n
  join public.callsling_companies c on c.company_id = n.company_id
  where n.tracking_number_id = number_id
$$;
revoke all on function public.where_shown_text(text, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.client_of_number(text) from public, anon, authenticated;

-- Before an entry is saved on a number, a number the table lacks, or holds without a company, is
-- recorded from CallSling's stored data, as the config page finds it (facadePhones in
-- src/lib/contacts.ts): the newest read of the API's tracking numbers if it lists the number, else
-- the newest call delivery naming it. Like the sync and the deliveries' trigger, this adds a
-- number and gives one without a company the company CallSling names; it overwrites nothing. A
-- number CallSling's data doesn't name is left to the foreign key, which refuses the entry.
create function public.record_where_shown_number()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  listed_phone text;
  listed_company text;
  seen_phone text;
  seen_company text;
begin
  if exists (select 1 from public.callsling_numbers n
      where n.tracking_number_id = new.tracking_number_id and n.company_id is not null) then
    return new;
  end if;
  -- Company 0 is CallSling's "none".
  select nullif(btrim(r.payload ->> 'tracking_phone_number'), ''),
      nullif(nullif(btrim(r.payload ->> 'company_id'), ''), '0')
    into listed_phone, listed_company
    from public.callsling_api_rows r
    where r.kind = 'tracking_number' and r.callsling_id = new.tracking_number_id
    order by r.read_at desc, r.stored_at desc
    limit 1;
  if listed_phone is null then
    -- The newest call naming the number and its company, by when CallSling sent it, as routing
    -- orders calls (src/lib/routing.ts).
    select nullif(btrim(d.payload #>> '{call,tracking_phone_number}'), ''),
        nullif(nullif(btrim(d.payload #>> '{call,company,company_id}'), ''), '0')
      into seen_phone, seen_company
      from public.callsling_deliveries d
      where btrim(d.payload #>> '{call,tracking_number_id}') = new.tracking_number_id
        and nullif(btrim(d.payload #>> '{call,tracking_phone_number}'), '') is not null
        and nullif(nullif(btrim(d.payload #>> '{call,company,company_id}'), ''), '0') is not null
        and nullif(btrim(d.payload #>> '{call,company,company_name}'), '') is not null
      order by coalesce(
          case when d.payload ->> 'timestamp' ~ '^[0-9]{1,12}(\.[0-9]+)?$'
              and (d.payload ->> 'timestamp')::numeric > 0
            then to_timestamp((d.payload ->> 'timestamp')::numeric) end,
          d.received_at) desc,
        d.received_at desc
      limit 1;
    listed_phone := seen_phone;
    listed_company := seen_company;
  end if;
  if listed_phone is not null then
    insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
      values (new.tracking_number_id, listed_phone, listed_company)
      on conflict (tracking_number_id) do update
        set company_id = excluded.company_id
        where public.callsling_numbers.company_id is null and excluded.company_id is not null;
  end if;
  return new;
end;
$$;
revoke all on function public.record_where_shown_number() from public, anon, authenticated;
create trigger record_where_shown_number
  before insert or update of tracking_number_id on public.where_shown
  for each row execute function public.record_where_shown_number();

create function public.log_where_shown_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE' and (old.tracking_number_id is distinct from new.tracking_number_id
    or old.id is distinct from new.id);
  -- By the stored fields, not by how they read (review 1 of #162).
  changed boolean := tg_op = 'UPDATE'
    and (old.kind, old.domain_id, old.note) is distinct from (new.kind, new.domain_id, new.note);
  old_client uuid;
  new_client uuid;
  was text;
  now_is text;
begin
  if tg_op <> 'INSERT' then
    old_client := public.client_of_number(old.tracking_number_id);
    was := public.where_shown_text(old.tracking_number_id, old.kind, old.domain_id, old.note);
  end if;
  if tg_op <> 'DELETE' then
    new_client := public.client_of_number(new.tracking_number_id);
    now_is := public.where_shown_text(new.tracking_number_id, new.kind, new.domain_id, new.note);
  end if;
  if (tg_op = 'DELETE' or moved) and old_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old_client, 'where_shown', old.id::text, 'where_shown', 'removed', was, who);
  end if;
  if (tg_op = 'INSERT' or moved) and new_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new_client, 'where_shown', new.id::text, 'where_shown', 'added', now_is, who);
  elsif tg_op = 'UPDATE' and not moved and changed and new_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new_client, 'where_shown', new.id::text, 'where_shown', 'changed', was, now_is,
        who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_where_shown_change() from public, anon, authenticated;
create trigger log_where_shown_change
  after insert or update or delete on public.where_shown
  for each row execute function public.log_where_shown_change();

create trigger refuse_where_shown_truncate
  before truncate on public.where_shown
  for each statement execute function public.refuse_unlogged_config_change();

-- A Client-site domain removed is first cleared from each entry that names it, while its name can
-- still be read for the History; the foreign key stays as the guard.
create function public.clear_removed_domain()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.where_shown set domain_id = null where domain_id = old.id;
  return old;
end;
$$;
revoke all on function public.clear_removed_domain() from public, anon, authenticated;
create trigger clear_removed_domain
  before delete on public.client_domains
  for each row execute function public.clear_removed_domain();

-- The Source labels, moved in as somewhere else named as the label was.
insert into public.where_shown (tracking_number_id, kind, note)
select tracking_number_id, 'other', btrim(source)
from public.callsling_numbers
where source is not null;

alter table public.callsling_numbers drop column source;
drop policy "Signed-in users add CallSling numbers" on public.callsling_numbers;
drop policy "Signed-in users change CallSling numbers" on public.callsling_numbers;
revoke insert, update on public.callsling_numbers from authenticated;
