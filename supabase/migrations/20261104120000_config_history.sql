-- A Client's config History, and its Own email and Own phone edited in the app (#108, spec #102
-- stories 44, 63-66).
--
-- The change log keeps one entry per change to a Client's config: the Client, what changed (table,
-- row, field), before and after, who (the signed-in user's email) and when. A trigger on each
-- config table writes it, so no writer can forget it, and nothing changes or removes an entry,
-- whoever asks. Signed-in users read it; the anon role gets nothing. The config tables today are
-- the contacts, the Clients (name and flag) and the CallSling companies' links to Clients; each
-- later config table adds its own trigger. The Global settings belong to no Client.
--
-- A server read (#122) is entered once per Client and run, "read from our servers, <date>", rather
-- than once per address it read. A run is one transaction: Claude's data step writes a read's rows
-- together. A Client's first read is the starting point every later change compares with; a later
-- read's rows are also logged as added, so what it brought in is kept. Any later change, move or
-- removal of a row is logged like any other, with no one named when it is made outside the app.
-- A truncate, which fires no row trigger, is refused on the logged tables, and so are a Client's
-- removal and a new id for it, since its History is filed under it.
--
-- Signed-in users add, change and remove a Client's Own email and Own phone, which start empty
-- (#122); where they are first filled from is to be discussed later (Stefan, 2026-10-29). The
-- Facade emails stay the server read's. Access rules stay deferred (#12): anyone signed in may.
--
-- The unused facade_email column on Clients is dropped (#102): it held no value live on
-- 2026-11-04, so there was nothing to compare with the server read.

alter table public.clients drop column facade_email;

-- A row typed in the app is the app's, dated the day it was added, and confirmed: staff typed it.
alter table public.client_contacts
  drop constraint client_contacts_origin_check,
  add constraint client_contacts_origin_check check (origin in ('server read', 'app')),
  alter column origin set default 'app',
  alter column origin_date set default current_date,
  alter column status set default 'confirmed';

create policy "Signed-in users add Own emails and Own phones" on public.client_contacts
  for insert to authenticated
  with check (kind in ('own_email', 'own_phone') and origin = 'app');
create policy "Signed-in users change Own emails and Own phones" on public.client_contacts
  for update to authenticated
  using (kind in ('own_email', 'own_phone') and origin = 'app')
  with check (kind in ('own_email', 'own_phone') and origin = 'app');
create policy "Signed-in users remove Own emails and Own phones" on public.client_contacts
  for delete to authenticated
  using (kind in ('own_email', 'own_phone') and origin = 'app');
-- The browser names the Client, the kind and the value; the rest is the defaults above. Only the
-- value changes afterwards, so a row never moves to another Client or kind.
grant insert (client_id, kind, value), update (value), delete on public.client_contacts
  to authenticated;

create table public.config_changes (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id),
  -- What changed: the table and row, and the field, a column or, for a contact, its kind
  -- ("own_email"). A server read names no row or field.
  table_name text not null,
  row_id text,
  field text,
  change text not null check (change in ('added', 'changed', 'removed', 'server read')),
  -- As text. A server read's after is the day it read, as a calendar date ("2026-10-29").
  before text,
  after text,
  -- The signed-in user's email. Null for a change made outside the app, such as Claude's data
  -- step through the database.
  changed_by text,
  changed_at timestamptz not null default now()
);
create index config_changes_newest on public.config_changes (client_id, changed_at desc, id desc);
-- One read entry per Client and run: now() is the run's transaction start.
create unique index config_changes_one_server_read on public.config_changes (client_id, changed_at)
  where change = 'server read';
alter table public.config_changes enable row level security;
create policy "Signed-in users read config History" on public.config_changes
  for select to authenticated using (true);
revoke all on public.config_changes from public, anon, authenticated;
grant select on public.config_changes to authenticated;

-- Kept forever: nothing changes or removes an entry, whoever asks.
create function public.refuse_config_change_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A Client''s History is kept as it happened: % is refused', tg_op;
end;
$$;
revoke all on function public.refuse_config_change_edit() from public, anon, authenticated;
create trigger refuse_config_changes_edit
  before update or delete on public.config_changes
  for each row execute function public.refuse_config_change_edit();
create trigger refuse_config_changes_truncate
  before truncate on public.config_changes
  for each statement execute function public.refuse_config_change_edit();

-- The server reads already held start their Clients' History (none live on 2026-11-04).
insert into public.config_changes (client_id, table_name, change, after, changed_at)
select client_id, 'client_contacts', 'server read', origin_date::text, min(created_at)
from public.client_contacts
where origin = 'server read'
group by client_id, origin_date;

-- A contact's logged fields are its value (as its kind), its forwarding and its status; its
-- Client, kind and id say where it is. Where it came from (origin, origin_date, created_at) isn't
-- logged. A row that arrives at a Client, added or moved from another, is logged as added, with
-- its forwarding ("info@… → nowhere" to "info@… → owner@…") and its status when unconfirmed. One
-- that leaves, removed or moved to another, is logged with its forwarding ending, and as removed.
-- Within one Client, a row given another kind or id is removed and added; each field that changes
-- is logged before and after. The rows a server read adds are logged once per Client and run, as
-- the read, and after a Client's first read each also as arriving.
create function public.log_client_contact_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE' and old.client_id is distinct from new.client_id;
  arriving boolean := (tg_op = 'INSERT' and new.origin <> 'server read') or moved;
begin
  if tg_op = 'INSERT' and new.origin = 'server read' then
    arriving := exists (select 1 from public.config_changes
      where client_id = new.client_id and change = 'server read' and changed_at < now());
    insert into public.config_changes (client_id, table_name, change, after)
      values (new.client_id, 'client_contacts', 'server read', new.origin_date::text)
      on conflict (client_id, changed_at) where change = 'server read' do nothing;
  end if;
  if tg_op = 'DELETE' or moved then
    if cardinality(old.forwards_to) > 0 then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, before, after, changed_by)
        values (old.client_id, 'client_contacts', old.id::text, 'forwards_to', 'changed',
          old.value || ' → ' || array_to_string(old.forwards_to, ', '), old.value || ' → nowhere',
          who);
    end if;
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'client_contacts', old.id::text, old.kind, 'removed', old.value, who);
  end if;
  if arriving then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'client_contacts', new.id::text, new.kind, 'added', new.value, who);
    if cardinality(new.forwards_to) > 0 then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, before, after, changed_by)
        values (new.client_id, 'client_contacts', new.id::text, 'forwards_to', 'changed',
          new.value || ' → nowhere',
          new.value || ' → ' || array_to_string(new.forwards_to, ', '), who);
    end if;
    if new.status <> 'confirmed' then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, after, changed_by)
        values (new.client_id, 'client_contacts', new.id::text, 'status', 'changed',
          new.value || ' (' || new.status || ')', who);
    end if;
  elsif tg_op = 'UPDATE' then
    if old.kind is distinct from new.kind or old.id is distinct from new.id then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, before, changed_by)
        values (old.client_id, 'client_contacts', old.id::text, old.kind, 'removed', old.value,
          who);
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, after, changed_by)
        values (new.client_id, 'client_contacts', new.id::text, new.kind, 'added', new.value, who);
    elsif old.value is distinct from new.value then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, before, after, changed_by)
        values (new.client_id, 'client_contacts', new.id::text, new.kind, 'changed', old.value,
          new.value, who);
    end if;
    if old.forwards_to is distinct from new.forwards_to then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, before, after, changed_by)
        values (new.client_id, 'client_contacts', new.id::text, 'forwards_to', 'changed',
          old.value || ' → ' || coalesce(nullif(array_to_string(old.forwards_to, ', '), ''), 'nowhere'),
          new.value || ' → ' || coalesce(nullif(array_to_string(new.forwards_to, ', '), ''), 'nowhere'),
          who);
    end if;
    if old.status is distinct from new.status then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, before, after, changed_by)
        values (new.client_id, 'client_contacts', new.id::text, 'status', 'changed',
          old.value || ' (' || old.status || ')', new.value || ' (' || new.status || ')', who);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.log_client_contact_change() from public, anon, authenticated;
create trigger log_client_contact_change
  after insert or update or delete on public.client_contacts
  for each row execute function public.log_client_contact_change();

-- A truncate fires no row trigger, so it would change a Client's config unlogged: the logged
-- tables refuse it. Their rows are removed one by one, as the data step does.
create function public.refuse_unlogged_config_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A change to % would go unlogged in its Client''s History: % is refused',
    tg_table_name, tg_op;
end;
$$;
revoke all on function public.refuse_unlogged_config_change() from public, anon, authenticated;
create trigger refuse_client_contacts_truncate
  before truncate on public.client_contacts
  for each statement execute function public.refuse_unlogged_config_change();
create trigger refuse_callsling_companies_truncate
  before truncate on public.callsling_companies
  for each statement execute function public.refuse_unlogged_config_change();
-- A Client is never removed and keeps its id, which its History is filed under.
create trigger refuse_clients_removal
  before delete on public.clients
  for each row execute function public.refuse_unlogged_config_change();
create trigger refuse_clients_new_id
  before update on public.clients
  for each row when (old.id is distinct from new.id)
  execute function public.refuse_unlogged_config_change();
create trigger refuse_clients_truncate
  before truncate on public.clients
  for each statement execute function public.refuse_unlogged_config_change();

-- A Client added, renamed, or its flag set or cleared, a flag it is added with included.
create function public.log_client_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
begin
  if tg_op = 'INSERT' then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.id, 'clients', new.id::text, 'name', 'added', new.name, who);
    if new.flag is not null then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, after, changed_by)
        values (new.id, 'clients', new.id::text, 'flag', 'changed', new.flag, who);
    end if;
    return null;
  end if;
  if old.name is distinct from new.name then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'name', 'changed', old.name, new.name, who);
  end if;
  if old.flag is distinct from new.flag then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'flag', 'changed', old.flag, new.flag, who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_client_change() from public, anon, authenticated;
create trigger log_client_change
  after insert or update on public.clients
  for each row execute function public.log_client_change();

-- A CallSling company linked to a Client or unlinked from it, on the CallSling page (#30): its
-- numbers become or stop being the Client's Facade phones. The link is logged; the company, by
-- its name and ID as they were. A move, a new company ID or a removal outside the app is logged as
-- the link leaving one Client and arriving at the other. CallSling's campaign isn't logged.
create function public.log_callsling_link_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
begin
  if tg_op = 'UPDATE' and old.client_id is not distinct from new.client_id
      and old.company_id is not distinct from new.company_id then
    return null;
  end if;
  if tg_op <> 'INSERT' and old.client_id is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'callsling_companies', old.company_id, 'callsling_company',
        'removed', old.company_name || ' (Company ' || old.company_id || ')', who);
  end if;
  if tg_op <> 'DELETE' and new.client_id is not null then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'callsling_companies', new.company_id, 'callsling_company',
        'added', new.company_name || ' (Company ' || new.company_id || ')', who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_callsling_link_change() from public, anon, authenticated;
create trigger log_callsling_link_change
  after insert or update or delete on public.callsling_companies
  for each row execute function public.log_callsling_link_change();
