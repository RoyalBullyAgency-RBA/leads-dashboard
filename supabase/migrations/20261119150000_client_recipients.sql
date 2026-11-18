-- A Client's recipients, and the Global recipients shown on its config page "from Global" with one
-- switch: off for this Client (#116, spec #102 stories 46-50, 52 and 57). Nothing is sent by them
-- yet (#10).
--
-- Signed-in users add, change and remove a Client's own recipients on its config page. A Global
-- recipient is still never removed from the browser, and no recipient moves between a Client and
-- Global, or to another Client. Access rules stay deferred (#12): anyone signed in may.
--
-- A Global recipient switched off for one Client is a row per Client and Global recipient that is
-- off. Nothing else about a Global recipient changes per Client.
--
-- A Client's list gains the Client (email to its Own email, form only, on) once the Client first
-- has an Own email that is an address, whatever else the list holds and however the Own email came
-- to be one: added, corrected, turned from another contact or moved from another Client. Own emails
-- start empty (#122), so until then the list holds only the Global recipients and any staff added.
-- After that the Client's recipient is staff's to change: changing or removing the Own email
-- doesn't change it, and an Own email added or changed after they remove it doesn't bring it back.
--
-- Each change is in the Client's History.

drop policy "Signed-in users add Global recipients" on public.recipients;
drop policy "Signed-in users change Global recipients" on public.recipients;
create policy "Signed-in users add recipients" on public.recipients
  for insert to authenticated with check (true);
create policy "Signed-in users change recipients" on public.recipients
  for update to authenticated using (true) with check (true);
create policy "Signed-in users remove a Client's recipients" on public.recipients
  for delete to authenticated using (client_id is not null);
-- The browser names a new recipient's Client; it still can't change one's Client.
grant insert (client_id), delete on public.recipients to authenticated;

create table public.global_recipients_off (
  client_id uuid not null references public.clients (id),
  -- A Global recipient, which can't be removed or given to a Client while it is off for one.
  recipient_id uuid not null references public.recipients (id),
  created_at timestamptz not null default now(),
  primary key (client_id, recipient_id)
);
alter table public.global_recipients_off enable row level security;
create policy "Signed-in users read the Global recipients off per Client"
  on public.global_recipients_off for select to authenticated using (true);
create policy "Signed-in users switch a Global recipient off for a Client"
  on public.global_recipients_off for insert to authenticated with check (true);
create policy "Signed-in users switch a Global recipient back on for a Client"
  on public.global_recipients_off for delete to authenticated using (true);
revoke all on public.global_recipients_off from public, anon, authenticated;
grant select, insert (client_id, recipient_id), delete on public.global_recipients_off
  to authenticated;

-- Only a Global recipient is switched off for a Client. Checked after the statement, as the next
-- check is, so a recipient moved to a Client in the same statement (a data-modifying CTE) is seen.
create function public.refuse_off_for_own_recipient()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.recipients where id = new.recipient_id and client_id is null)
  then
    raise exception 'Only a Global recipient is switched off for a Client';
  end if;
  return null;
end;
$$;
revoke all on function public.refuse_off_for_own_recipient() from public, anon, authenticated;
create trigger refuse_off_for_own_recipient
  after insert or update on public.global_recipients_off
  for each row execute function public.refuse_off_for_own_recipient();

-- A Global recipient that is off for a Client stays Global, so its switch-offs keep meaning.
create function public.refuse_global_recipient_to_client()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.global_recipients_off where recipient_id = new.id) then
    raise exception '% is off for a Client, so it stays Global', old.name;
  end if;
  return null;
end;
$$;
revoke all on function public.refuse_global_recipient_to_client() from public, anon, authenticated;
create trigger refuse_global_recipient_to_client
  after update of client_id on public.recipients
  for each row when (old.client_id is null and new.client_id is not null)
  execute function public.refuse_global_recipient_to_client();

-- A switch-off is logged under its Client as the Global recipient going from on to off, by the
-- recipient's name; its removal, back on. One moved to another Client or recipient is both.
-- created_at isn't logged. The name is read after the statement, so a recipient removed in the same
-- statement as its switch-off (a data-modifying CTE) has none: that write is refused rather than
-- logged without one. Switching it back on for its Clients first, then removing it, works.
create function public.log_global_recipient_off_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE' and (old.client_id is distinct from new.client_id
    or old.recipient_id is distinct from new.recipient_id);
  name text;
begin
  if tg_op = 'DELETE' or moved then
    select r.name into name from public.recipients r where r.id = old.recipient_id;
    if name is null then
      raise exception 'Switch a Global recipient back on for its Clients before removing it';
    end if;
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (old.client_id, 'global_recipients_off', old.recipient_id::text, 'from_global',
        'changed', name || ' (off)', name || ' (on)', who);
  end if;
  if tg_op = 'INSERT' or moved then
    select r.name into name from public.recipients r where r.id = new.recipient_id;
    if name is null then
      raise exception 'A Global recipient removed in the same write can''t be switched off';
    end if;
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'global_recipients_off', new.recipient_id::text, 'from_global',
        'changed', name || ' (on)', name || ' (off)', who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_global_recipient_off_change() from public, anon, authenticated;
create trigger log_global_recipient_off_change
  after insert or update or delete on public.global_recipients_off
  for each row execute function public.log_global_recipient_off_change();
create trigger refuse_global_recipients_off_truncate
  before truncate on public.global_recipients_off
  for each statement execute function public.refuse_unlogged_config_change();

-- The Clients given their own recipient: once, so staff's later changes, removal included, stand.
-- Whether the Client has other recipients doesn't matter (review 1 of #163). Nothing in the browser
-- reads or writes it.
create table public.client_recipient_added (
  client_id uuid primary key references public.clients (id),
  created_at timestamptz not null default now()
);
alter table public.client_recipient_added enable row level security;
revoke all on public.client_recipient_added from public, anon, authenticated;

-- Whether an Own email is an address the Client's recipient can use, in the shape the app checks.
create function public.is_email_address(value text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select value ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
$$;
revoke all on function public.is_email_address(text) from public, anon, authenticated;

-- The Client as its own recipient, from its Own email, unless it was given one before. An Own email
-- that isn't an address is left out rather than refused, and the next write that leaves the Client
-- an Own email that is one tries again.
create function public.seed_client_recipient(for_client uuid, own_email text)
returns void
language sql security definer
set search_path = ''
as $$
  with added as (
    insert into public.client_recipient_added (client_id)
    select for_client
    where public.is_email_address(own_email)
    on conflict (client_id) do nothing
    returning client_id
  )
  insert into public.recipients (client_id, name, how, address, channels)
  select client_id, 'the Client', 'email', own_email, '{form}' from added
$$;
revoke all on function public.seed_client_recipient(uuid, text) from public, anon, authenticated;

create function public.seed_client_recipient_on_own_email()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.seed_client_recipient(new.client_id, new.value);
  return null;
end;
$$;
revoke all on function public.seed_client_recipient_on_own_email()
  from public, anon, authenticated;
-- On every write that leaves an Own email, not only an insert (review 2 of #163, F3): an Own email
-- corrected into an address, a contact turned into an Own email or moved to another Client. The
-- marker keeps it to once. After log_client_contact_change, by name, so History shows the Own email
-- first.
create trigger seed_client_recipient
  after insert or update on public.client_contacts
  for each row when (new.kind = 'own_email')
  execute function public.seed_client_recipient_on_own_email();

-- Clients whose Own email was set before the list existed: from their first that is an address
-- (none live on 2026-11-05).
select public.seed_client_recipient(client_id, value)
from (
  select distinct on (client_id) client_id, value
  from public.client_contacts
  where kind = 'own_email' and public.is_email_address(value)
  order by client_id, created_at, value
) first_own_email;
