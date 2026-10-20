-- A Client's contacts, as copied from the Client Contacts page in royal-bully-ops (#52, #53). The
-- page stays the record until editing exists in the app; this is a dated copy of it, one row per
-- contact. Facade phones aren't here: they are read from the CallSling connection.
--
-- Read-only from the browser (Stefan, #52): anyone signed in reads it, and no one signed in can
-- add, change or remove a row. The rows are written by Claude's data step, which replaces a
-- version's rows in one transaction. The anon role gets nothing.

create table public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  kind text not null check (kind in ('facade_email', 'own_email', 'own_phone')),
  -- As Client Contacts writes it.
  value text not null check (btrim(value) <> ''),
  -- Where a Facade email forwards today. Only a Facade email forwards.
  forwards_to text[] not null default '{}'
    check (kind = 'facade_email' or cardinality(forwards_to) = 0),
  -- Client Contacts marks a value it hasn't confirmed; the app shows it as unconfirmed.
  status text not null check (status in ('confirmed', 'unconfirmed')),
  -- The Client Contacts version the row was copied from, and that version's date ("v43, 18 Oct").
  client_contacts_version integer not null check (client_contacts_version > 0),
  client_contacts_date date not null,
  created_at timestamptz not null default now()
);
create index client_contacts_client_id on public.client_contacts (client_id);
alter table public.client_contacts enable row level security;
create policy "Signed-in users read Client contacts" on public.client_contacts
  for select to authenticated using (true);

revoke all on public.client_contacts from public, anon, authenticated;
grant select on public.client_contacts to authenticated;
