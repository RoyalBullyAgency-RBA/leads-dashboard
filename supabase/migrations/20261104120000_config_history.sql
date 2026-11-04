-- A Client's config History, and its Own email and Own phone edited in the app (#108, spec #102
-- stories 44, 63-66).
--
-- The change log keeps one entry per change to a Client's config: the Client, what changed (table,
-- row, field), before and after, who (the signed-in user's email) and when. A trigger on each
-- config table writes it, so no writer can forget it, and nothing changes or removes an entry,
-- whoever asks. Signed-in users read it; the anon role gets nothing. Each later config table adds
-- its own trigger.
--
-- A server read (#122) is entered once per Client and day, "read from our servers, <date>", the
-- starting point every later change compares with, rather than once per address it read.
--
-- Signed-in users add, change and remove a Client's Own email and Own phone, which start empty
-- (#122); where they are first filled from is to be discussed later (Stefan, 2026-10-29). The
-- Facade emails stay the server read's. Access rules stay deferred (#12): anyone signed in may.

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
create unique index config_changes_one_server_read on public.config_changes (client_id, after)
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

-- A contact typed in the app is logged as added, changed or removed. A server-read row is logged
-- once per Client and day as the read; the data step replaces a read's rows, so their removal and
-- any change to them stand under the read that replaces them.
create function public.log_client_contact_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
begin
  if tg_op = 'INSERT' and new.origin = 'server read' then
    insert into public.config_changes (client_id, table_name, change, after)
      values (new.client_id, 'client_contacts', 'server read', new.origin_date::text)
      on conflict (client_id, after) where change = 'server read' do nothing;
  elsif tg_op = 'INSERT' then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'client_contacts', new.id::text, new.kind, 'added', new.value, who);
  elsif old.origin = 'server read' then
    null;
  elsif tg_op = 'DELETE' then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'client_contacts', old.id::text, old.kind, 'removed', old.value, who);
  elsif old.value is distinct from new.value then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'client_contacts', new.id::text, new.kind, 'changed', old.value,
        new.value, who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_client_contact_change() from public, anon, authenticated;
create trigger log_client_contact_change
  after insert or update or delete on public.client_contacts
  for each row execute function public.log_client_contact_change();

-- A Client added, renamed, or its flag set or cleared. Clients are never removed.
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
