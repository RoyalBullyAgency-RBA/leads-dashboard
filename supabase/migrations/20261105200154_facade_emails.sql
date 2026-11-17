-- A Client's Facade emails, edited in the app by Facade domain; Client Contacts retires (#114,
-- spec #102 stories 4, 33-39).
--
-- Each Facade email is on one of its Client's Facade domains (*_client_domains.sql), where
-- catch-all is on. This makes the Facade domains the server-read addresses (#122) use: a domain no
-- Client has becomes a Facade domain of the address's Client, and the Client's own Client site
-- becomes both. An address on another Client's domain is kept, and the config page flags it; none
-- existed live on 2026-11-05, when no contact was held yet. From here an address on any other
-- domain is refused as it is added or changed, whoever writes it, so a server read makes a
-- Client's Facade domains before its addresses. A Facade email moved to another Client keeps its
-- address; a domain renamed, removed or made a Client site only leaves its addresses in place.
-- The config page flags those too.
--
-- Signed-in users now add, change and remove Facade emails as well as Own emails and Own phones, a
-- server-read address included; the grants are unchanged, so where an address forwards and its
-- status stay the server read's until the app forwards (#10). Access rules stay deferred (#12).
--
-- Where a Facade email is shown uses the same table as a Facade phone (*_where_shown.sql), logged
-- under its Client with the address. A Facade email removed, or made another kind, first loses its
-- places, so their removal is logged with the address; one moved to another Client takes its
-- places along, each logged as leaving the one and arriving at the other.
--
-- The unused facade_email column on Clients went in *_config_history.sql (#108): it held no value
-- live on 2026-11-04, nor on 2026-11-05 (15 Clients, none set), so there was nothing to compare
-- with the server read.

-- The Facade domains the server-read Facade emails use. Each change is in the Client's History.
update public.client_domains d set role = 'both'
where d.role = 'client_site' and exists (
  select 1 from public.client_contacts c
  where c.kind = 'facade_email' and c.client_id = d.client_id
    and lower(split_part(c.value, '@', 2)) = d.name);
insert into public.client_domains (client_id, name, role)
select distinct on (domain) client_id, domain, 'facade_domain'
from (
  select client_id, lower(split_part(value, '@', 2)) as domain, created_at
  from public.client_contacts
  where kind = 'facade_email'
) read
where domain ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$'
  and not exists (select 1 from public.client_domains d where d.name = read.domain)
order by domain, created_at;

-- An address added, or changed onto another domain or kind, is on one of its Client's Facade
-- domains.
create function public.refuse_off_domain_facade_email()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  domain text := lower(split_part(new.value, '@', 2));
  holder text;
begin
  if tg_op = 'UPDATE' and old.value = new.value and old.kind = new.kind then
    return new;
  end if;
  if not exists (
    select 1 from public.client_domains d
    where d.client_id = new.client_id and d.role <> 'client_site' and d.name = domain
  ) then
    select c.name into holder from public.clients c where c.id = new.client_id;
    raise exception using errcode = 'check_violation',
      message = format('%s isn''t one of %s''s Facade domains.', domain, holder);
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_off_domain_facade_email() from public, anon, authenticated;
create trigger refuse_off_domain_facade_email
  before insert or update of value, kind on public.client_contacts
  for each row when (new.kind = 'facade_email')
  execute function public.refuse_off_domain_facade_email();

-- Every contact is the app's to edit now; only what is typed in the app is added from it.
drop policy "Signed-in users add Own emails and Own phones" on public.client_contacts;
drop policy "Signed-in users change Own emails and Own phones" on public.client_contacts;
drop policy "Signed-in users remove Own emails and Own phones" on public.client_contacts;
create policy "Signed-in users add contacts" on public.client_contacts
  for insert to authenticated with check (origin = 'app');
create policy "Signed-in users change contacts" on public.client_contacts
  for update to authenticated using (true) with check (true);
create policy "Signed-in users remove contacts" on public.client_contacts
  for delete to authenticated using (true);

-- Where a Facade email is shown: a place is a Facade phone's or a Facade email's, never both.
alter table public.where_shown
  alter column tracking_number_id drop not null,
  add column contact_id uuid references public.client_contacts (id),
  add constraint where_shown_phone_or_email check (num_nonnulls(tracking_number_id, contact_id) = 1);
create index where_shown_contact on public.where_shown (contact_id);
grant insert (contact_id) on public.where_shown to authenticated;

create function public.refuse_place_of_own_contact()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.client_contacts c
      where c.id = new.contact_id and c.kind = 'facade_email') then
    raise exception 'Only a Facade email is shown somewhere; an Own email or Own phone isn''t';
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_place_of_own_contact() from public, anon, authenticated;
create trigger refuse_place_of_own_contact
  before insert or update of contact_id on public.where_shown
  for each row when (new.contact_id is not null)
  execute function public.refuse_place_of_own_contact();

-- How History says a place: the number or address, and the place.
create function public.where_shown_text(number_id text, contact uuid, kind text, domain_id uuid,
  note text)
returns text
language sql stable
set search_path = ''
as $$
  select coalesce(
      (select n.phone_number from public.callsling_numbers n where n.tracking_number_id = number_id),
      (select c.value from public.client_contacts c where c.id = contact))
    || ' (' || case kind when 'other' then note else
      case kind when 'client_site' then 'Client site'
        when 'google_business_profile' then 'Google Business Profile' when 'ad' then 'Ad'
        else 'Social media' end
      || coalesce(' ' || (select d.name from public.client_domains d where d.id = domain_id), '')
      || coalesce(': ' || note, '') end || ')'
$$;
revoke all on function public.where_shown_text(text, uuid, text, uuid, text)
  from public, anon, authenticated;

-- As in *_where_shown.sql, with a Facade email's place under the address's Client.
create or replace function public.log_where_shown_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE' and (old.tracking_number_id is distinct from new.tracking_number_id
    or old.contact_id is distinct from new.contact_id or old.id is distinct from new.id);
  old_client uuid;
  new_client uuid;
  was text;
  now_is text;
begin
  if tg_op <> 'INSERT' then
    old_client := coalesce(public.client_of_number(old.tracking_number_id),
      (select c.client_id from public.client_contacts c where c.id = old.contact_id));
    was := public.where_shown_text(old.tracking_number_id, old.contact_id, old.kind,
      old.domain_id, old.note);
  end if;
  if tg_op <> 'DELETE' then
    new_client := coalesce(public.client_of_number(new.tracking_number_id),
      (select c.client_id from public.client_contacts c where c.id = new.contact_id));
    now_is := public.where_shown_text(new.tracking_number_id, new.contact_id, new.kind,
      new.domain_id, new.note);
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
  elsif tg_op = 'UPDATE' and not moved and was is distinct from now_is
      and new_client is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new_client, 'where_shown', new.id::text, 'where_shown', 'changed', was, now_is,
        who);
  end if;
  return null;
end;
$$;
drop function public.where_shown_text(text, text, uuid, text);

-- A Facade email removed first loses its places, while its address can still be read for the
-- History; the foreign key stays as the guard.
create function public.clear_removed_contact_places()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.where_shown where contact_id = old.id;
  return old;
end;
$$;
revoke all on function public.clear_removed_contact_places() from public, anon, authenticated;
create trigger clear_removed_contact_places
  before delete on public.client_contacts
  for each row execute function public.clear_removed_contact_places();

-- A contact written outside the app keeps its places right. One that stops being a Facade email
-- first loses its places, logged with the address while it can still be read, as when it is
-- removed. One moved to another Client takes its places along: each is logged as leaving the
-- first Client before the move and arriving at the second after it, so each says the address it
-- had there.
create function public.keep_contact_places()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  client uuid := case tg_when when 'BEFORE' then old.client_id else new.client_id end;
  change text := case tg_when when 'BEFORE' then 'removed' else 'added' end;
begin
  if tg_when = 'BEFORE' and new.kind <> 'facade_email' then
    delete from public.where_shown where contact_id = old.id;
    return new;
  end if;
  if old.client_id is not distinct from new.client_id then
    return new;
  end if;
  insert into public.config_changes
    (client_id, table_name, row_id, field, change, before, after, changed_by)
  select client, 'where_shown', w.id::text, 'where_shown', change,
    case change when 'removed' then t.text end, case change when 'added' then t.text end, who
  from public.where_shown w,
    lateral (select public.where_shown_text(null, w.contact_id, w.kind, w.domain_id, w.note)
      as text) t
  where w.contact_id = old.id
  order by w.created_at, w.id;
  return new;
end;
$$;
revoke all on function public.keep_contact_places() from public, anon, authenticated;
create trigger keep_contact_places
  before update of kind, client_id on public.client_contacts
  for each row when (old.kind = 'facade_email')
  execute function public.keep_contact_places();
-- Named to fire after log_client_contact_change, so a place arrives after its address.
create trigger log_moved_contact_places
  after update of client_id on public.client_contacts
  for each row when (old.kind = 'facade_email' and new.kind = 'facade_email'
    and old.client_id is distinct from new.client_id)
  execute function public.keep_contact_places();
