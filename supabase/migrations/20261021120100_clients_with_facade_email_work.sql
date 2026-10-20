-- The Clients with Facade email work that the seed from CallSling left out (#54, spec #52 stories
-- 20-22). Names only: their contacts come with the copy from the Client Contacts page, which
-- lives only in the database. None has a CallSling company, so none is linked here.
--
-- Home Base Roofing is not added: it is CallSling's North Dallas Roofing under its new name (the
-- check is on #54), so its contacts go to that Client.
--
-- A Client already added in the app under one of these names is left as it is.
insert into public.clients (name) values
  ('Adventure Rhyme'),
  ('Omerta Tattoo'),
  ('The Wedge'),
  ('Trinity Hearing')
on conflict do nothing;
