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
-- A Client's list gains the Client (email to its Own email, form only, on) when an Own email is
-- added while the Client has no recipient of its own. Own emails start empty (#122), so until then
-- the list holds only the Global recipients. After that the Client's recipient is staff's to
-- change: changing or removing the Own email doesn't change it.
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

-- Only a Global recipient is switched off for a Client.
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
  return new;
end;
$$;
revoke all on function public.refuse_off_for_own_recipient() from public, anon, authenticated;
create trigger refuse_off_for_own_recipient
  before insert or update on public.global_recipients_off
  for each row execute function public.refuse_off_for_own_recipient();

-- A Global recipient that is off for a Client stays Global, so its switch-offs keep meaning.
create function public.refuse_global_recipient_to_client()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.global_recipients_off where recipient_id = old.id) then
    raise exception '% is off for a Client, so it stays Global', old.name;
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_global_recipient_to_client() from public, anon, authenticated;
create trigger refuse_global_recipient_to_client
  before update of client_id on public.recipients
  for each row when (old.client_id is null and new.client_id is not null)
  execute function public.refuse_global_recipient_to_client();

-- A switch-off is logged under its Client as the Global recipient going from on to off, by the
-- recipient's name; its removal, back on. One moved to another Client or recipient is both.
-- created_at isn't logged.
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
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (old.client_id, 'global_recipients_off', old.recipient_id::text, 'from_global',
        'changed', name || ' (off)', name || ' (on)', who);
  end if;
  if tg_op = 'INSERT' or moved then
    select r.name into name from public.recipients r where r.id = new.recipient_id;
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

-- The Client as its own recipient, from its Own email, while it has no recipient of its own. An
-- address that isn't one is left out rather than refusing the Own email.
create function public.seed_client_recipient(for_client uuid, own_email text)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.recipients (client_id, name, how, address, channels)
  select for_client, 'the Client', 'email', own_email, '{form}'
  where own_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    and not exists (select 1 from public.recipients where client_id = for_client)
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
-- After log_client_contact_change, by name, so History shows the Own email first.
create trigger seed_client_recipient
  after insert on public.client_contacts
  for each row when (new.kind = 'own_email')
  execute function public.seed_client_recipient_on_own_email();

-- Clients whose Own email was set before the list existed: from their first (none live on
-- 2026-11-05).
select public.seed_client_recipient(client_id, value)
from (
  select distinct on (client_id) client_id, value
  from public.client_contacts
  where kind = 'own_email'
  order by client_id, created_at, value
) first_own_email;
