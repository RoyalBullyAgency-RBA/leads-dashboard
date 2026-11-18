-- The recipients: who gets a Client's Messages, and the Global recipients, who get every Client's
-- (#115, spec #102 stories 47-49, 51 and 57). Set in the app; nothing is sent by them yet (#10),
-- since today's forward is still set on each Facade on our server.
--
-- One row per recipient: its Client, or none for a Global recipient; a name ("Michael"); how they
-- are reached, by email or text, and the address or number; the Channels they get; on or off. An
-- address or number is checked for shape here as well as in the app, so no writer saves a typo.
--
-- Signed-in users add and change the Global recipients on the Global page. A Client's own
-- recipients, and a Global recipient switched off for one Client, are #116's. No one removes a
-- recipient from the browser: switching one off keeps its settings. Access rules stay deferred
-- (#12): anyone signed in may. The anon role gets nothing.
--
-- The Global recipients start with Michael: email to the Global forward the server read found
-- (#122), every Channel, on. Live there is no Global forward yet on 2026-11-05, so the seed also
-- runs when the server read first writes one, while Global has no recipient.
--
-- Each change is in History, a Global recipient's under no Client.

alter table public.config_changes alter column client_id drop not null;

create table public.recipients (
  id uuid primary key default gen_random_uuid(),
  -- None for a Global recipient.
  client_id uuid references public.clients (id),
  name text not null check (btrim(name) <> ''),
  how text not null check (how in ('email', 'text')),
  -- An email address, or a phone number for a text, as typed.
  address text not null,
  channels text[] not null default '{call,text,email,form,chat}'
    check (cardinality(channels) > 0 and channels <@ '{call,text,email,form,chat}'),
  switched_on boolean not null default true,
  created_at timestamptz not null default now(),
  -- The app's check (src/lib/recipients.ts): an email address has one @ and a dot after it, with
  -- no spaces; a phone number has at least 10 digits.
  constraint recipients_address_shape check (
    case how
      when 'email' then address ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      else length(regexp_replace(address, '\D', '', 'g')) >= 10
    end
  )
);
alter table public.recipients enable row level security;
create policy "Signed-in users read the recipients" on public.recipients
  for select to authenticated using (true);
create policy "Signed-in users add Global recipients" on public.recipients
  for insert to authenticated with check (client_id is null);
create policy "Signed-in users change Global recipients" on public.recipients
  for update to authenticated using (client_id is null) with check (client_id is null);
revoke all on public.recipients from public, anon, authenticated;
-- The browser never names a Client, so what it adds is Global.
grant select, insert (name, how, address, channels, switched_on),
  update (name, how, address, channels, switched_on) on public.recipients to authenticated;

-- A recipient as History shows it: "Michael · email m@… · call, text, email, form, chat · on".
create function public.recipient_text(r public.recipients)
returns text
language sql immutable
set search_path = ''
as $$
  select r.name || ' · ' || r.how || ' ' || r.address || ' · '
    || array_to_string(r.channels, ', ') || ' · ' || case when r.switched_on then 'on' else 'off' end
$$;
revoke all on function public.recipient_text(public.recipients) from public, anon, authenticated;

-- A recipient's logged columns are its name, how, address, Channels and on or off; its Client
-- (none for Global) and id say where it is; created_at isn't logged. One that arrives, added or
-- moved from elsewhere, is logged as added with all it has; one that leaves, removed or moved
-- away, as removed with all it had; a new id is both. Within one place, each column that changes is
-- logged before and after, with the recipient's name beside its value.
create function public.log_recipient_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE'
    and (old.client_id is distinct from new.client_id or old.id is distinct from new.id);
begin
  if tg_op = 'DELETE' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'recipients', old.id::text, 'recipient', 'removed',
        public.recipient_text(old), who);
  end if;
  if tg_op = 'INSERT' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'recipients', new.id::text, 'recipient', 'added',
        public.recipient_text(new), who);
  end if;
  if tg_op <> 'UPDATE' or moved then
    return null;
  end if;
  if old.name is distinct from new.name then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'recipients', new.id::text, 'name', 'changed', old.name, new.name,
        who);
  end if;
  if old.how is distinct from new.how then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'recipients', new.id::text, 'how', 'changed',
        old.name || ' (' || old.how || ')', new.name || ' (' || new.how || ')', who);
  end if;
  if old.address is distinct from new.address then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'recipients', new.id::text, 'address', 'changed',
        old.name || ' (' || old.address || ')', new.name || ' (' || new.address || ')', who);
  end if;
  if old.channels is distinct from new.channels then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'recipients', new.id::text, 'channels', 'changed',
        old.name || ' (' || array_to_string(old.channels, ', ') || ')',
        new.name || ' (' || array_to_string(new.channels, ', ') || ')', who);
  end if;
  if old.switched_on is distinct from new.switched_on then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'recipients', new.id::text, 'switched_on', 'changed',
        old.name || case when old.switched_on then ' (on)' else ' (off)' end,
        new.name || case when new.switched_on then ' (on)' else ' (off)' end, who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_recipient_change() from public, anon, authenticated;
create trigger log_recipient_change
  after insert or update or delete on public.recipients
  for each row execute function public.log_recipient_change();
-- A truncate fires no row trigger, so it would go unlogged.
create trigger refuse_recipients_truncate
  before truncate on public.recipients
  for each statement execute function public.refuse_unlogged_config_change();

-- Michael, from the Global forward the server read found: one recipient per address in it, by
-- email, every Channel, on. Only while Global has no recipient, so it runs once and never adds to
-- recipients set in the app. An address that isn't one is left out rather than refusing the read.
create function public.seed_global_recipients()
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.recipients (name, how, address)
  select 'Michael', 'email', address
  from public.global_settings, unnest(forward_to) with ordinality as f(address, n)
  where address ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    and not exists (select 1 from public.recipients where client_id is null)
  order by n
$$;
revoke all on function public.seed_global_recipients() from public, anon, authenticated;

create function public.seed_global_recipients_on_read()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.seed_global_recipients();
  return null;
end;
$$;
revoke all on function public.seed_global_recipients_on_read() from public, anon, authenticated;
create trigger seed_global_recipients
  after insert or update of forward_to on public.global_settings
  for each row execute function public.seed_global_recipients_on_read();

select public.seed_global_recipients();
