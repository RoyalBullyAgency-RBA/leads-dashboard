-- The contacts and the Global settings start from our own servers, not from the Client Contacts
-- page in royal-bully-ops, which is no longer a source (#122, Stefan 2026-10-24 and 2026-10-29).
-- So each row says where it came from and when ("server read, 29 Oct") in place of the Client
-- Contacts version and date. Nothing was ever copied from Client Contacts, so the tables are empty
-- live; a row left over would make the new not-null columns refuse to be added, and nothing changes.
--
-- Claude's data step reads every Facade domain's addresses and forwards from cPanel on rb-server
-- and rb-dedi and writes them here, in one transaction per write. Server-read rows are confirmed:
-- they are what the server does today.

alter table public.client_contacts
  drop column client_contacts_version,
  drop column client_contacts_date,
  -- Where the row came from. Only the server read so far; editing in the app (#102) adds its own.
  add column origin text not null check (origin in ('server read')),
  -- The day it was read, as a calendar date.
  add column origin_date date not null,
  add constraint client_contacts_server_read_confirmed
    check (origin <> 'server read' or status = 'confirmed');

alter table public.global_settings
  drop column client_contacts_version,
  drop column client_contacts_date,
  add column origin text not null check (origin in ('server read')),
  add column origin_date date not null;
