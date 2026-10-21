-- The Global settings: what applies to every Client (#52, #56). One row, copied from the Client
-- Contacts page in royal-bully-ops with the contacts (supabase/migrations/*_client_contacts.sql),
-- which stays the record until editing exists in the app. The spam check isn't stored: there is
-- none yet, and the app says so.
--
-- Read-only from the browser, as the contacts are: anyone signed in reads it, and no one signed in
-- can add, change or remove the row. Claude's data step writes it. The anon role gets nothing.

create table public.global_settings (
  -- Only ever true, so the table holds at most one row.
  id boolean primary key default true check (id),
  -- Where every lead is forwarded, e.g. Michael's copy. Set on each Facade on our server today:
  -- the app shows it but doesn't send it.
  forward_to text[] not null default '{}' check (array_position(forward_to, '') is null),
  -- The Client Contacts version the row was copied from, and that version's date ("v43, 18 Oct").
  client_contacts_version integer not null check (client_contacts_version > 0),
  client_contacts_date date not null,
  created_at timestamptz not null default now()
);
alter table public.global_settings enable row level security;
create policy "Signed-in users read the Global settings" on public.global_settings
  for select to authenticated using (true);

revoke all on public.global_settings from public, anon, authenticated;
grant select on public.global_settings to authenticated;
