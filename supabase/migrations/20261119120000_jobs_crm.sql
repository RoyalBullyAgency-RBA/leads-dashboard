-- A Client's Jobs CRM, and a key for it that can be set but never read back (#118, spec #102
-- stories 58-62 and 65).
--
-- Three Client columns: which Jobs CRM (free text; empty is "unknown"), how Jobs come in (API,
-- manual export or unknown) and our access (none, asked or have access). Signed-in users edit them
-- on the config page, as they already change a Client's name.
--
-- The key is kept in its own table, which no browser role may read or write. Signed-in users set,
-- replace and remove it through the functions below, which give back only when it was set and by
-- whom. An edge function that needs a key later reads it with the service role; none does yet.
-- Access rules stay deferred (#12): anyone signed in may.
--
-- Each change is in the Client's History (#108), written by a trigger like every config table's,
-- so a change made outside the app is logged too. A key change is logged as "set" or "removed",
-- never the key.

alter table public.clients
  -- Null is "unknown"; the page saves an empty box as null.
  add column jobs_crm text check (btrim(jobs_crm) <> ''),
  add column jobs_intake text not null default 'unknown'
    check (jobs_intake in ('API', 'manual export', 'unknown')),
  add column jobs_access text not null default 'none'
    check (jobs_access in ('none', 'asked', 'have access'));

-- One key per Client. Who set it is the signed-in user's email, null when set outside the app.
create table public.jobs_crm_keys (
  client_id uuid primary key references public.clients (id),
  key text not null check (btrim(key) <> ''),
  set_at timestamptz not null default now(),
  set_by text
);
alter table public.jobs_crm_keys enable row level security;
-- No policy and no grant: no browser role reads or writes a key. The service role keeps
-- Supabase's own grant, and the functions below run as their owner.
revoke all on public.jobs_crm_keys from public, anon, authenticated;

-- Sets or replaces a Client's key and answers when and by whom. The same key again changes
-- nothing, so it keeps the day it was first set.
create function public.set_jobs_crm_key(client uuid, jobs_crm_key text)
returns table (set_at timestamptz, set_by text)
language plpgsql volatile security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  typed text := btrim(jobs_crm_key);
begin
  if typed is null or typed = '' then
    raise exception 'Type the Jobs CRM key.' using errcode = '22023';
  end if;
  insert into public.jobs_crm_keys (client_id, key, set_by)
    values (client, typed, nullif(auth.jwt() ->> 'email', ''))
    on conflict (client_id) do update
      set key = excluded.key, set_at = now(), set_by = excluded.set_by
      where public.jobs_crm_keys.key is distinct from excluded.key;
  return query select k.set_at, k.set_by from public.jobs_crm_keys k where k.client_id = client;
end;
$$;

create function public.remove_jobs_crm_key(client uuid)
returns void
language sql volatile security definer
set search_path = ''
as $$
  delete from public.jobs_crm_keys where client_id = client;
$$;

-- When a Client's key was set and by whom; no row when it has none.
create function public.jobs_crm_key_set(client uuid)
returns table (set_at timestamptz, set_by text)
language sql stable security definer
set search_path = ''
as $$
  select k.set_at, k.set_by from public.jobs_crm_keys k where k.client_id = client;
$$;

revoke all on function public.set_jobs_crm_key(uuid, text) from public, anon, authenticated;
revoke all on function public.remove_jobs_crm_key(uuid) from public, anon, authenticated;
revoke all on function public.jobs_crm_key_set(uuid) from public, anon, authenticated;
grant execute on function public.set_jobs_crm_key(uuid, text) to authenticated;
grant execute on function public.remove_jobs_crm_key(uuid) to authenticated;
grant execute on function public.jobs_crm_key_set(uuid) to authenticated;

-- The Jobs CRM columns, logged like a Client's name and flag (*_config_history.sql): each that
-- changes, before and after, and a Client added with any of them not at its default. A trigger of
-- its own, so the name's entry comes first: triggers of one event fire in name order.
create function public.log_client_jobs_crm_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  old_crm text := case when tg_op = 'UPDATE' then old.jobs_crm end;
  old_intake text := case when tg_op = 'UPDATE' then old.jobs_intake else 'unknown' end;
  old_access text := case when tg_op = 'UPDATE' then old.jobs_access else 'none' end;
begin
  if old_crm is distinct from new.jobs_crm then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'jobs_crm', 'changed', old_crm, new.jobs_crm, who);
  end if;
  if old_intake is distinct from new.jobs_intake then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'jobs_intake', 'changed', old_intake,
        new.jobs_intake, who);
  end if;
  if old_access is distinct from new.jobs_access then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'jobs_access', 'changed', old_access,
        new.jobs_access, who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_client_jobs_crm_change() from public, anon, authenticated;
create trigger log_client_jobs_crm_change
  after insert or update on public.clients
  for each row execute function public.log_client_jobs_crm_change();

-- A key arriving at a Client (set, or moved from another) is logged as added, "set"; one leaving
-- (removed, or moved away) as removed; a replaced one as changed, "set" to "set". When and by whom
-- it was set aren't logged: the entry says both.
create function public.log_jobs_crm_key_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE' and old.client_id is distinct from new.client_id;
begin
  if tg_op = 'DELETE' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'jobs_crm_keys', old.client_id::text, 'jobs_crm_key', 'removed',
        'set', who);
  end if;
  if tg_op = 'INSERT' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'jobs_crm_keys', new.client_id::text, 'jobs_crm_key', 'added', 'set',
        who);
  elsif tg_op = 'UPDATE' and old.key is distinct from new.key then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'jobs_crm_keys', new.client_id::text, 'jobs_crm_key', 'changed',
        'set', 'set', who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_jobs_crm_key_change() from public, anon, authenticated;
create trigger log_jobs_crm_key_change
  after insert or update or delete on public.jobs_crm_keys
  for each row execute function public.log_jobs_crm_key_change();
-- A truncate fires no row trigger, so it would remove keys unlogged.
create trigger refuse_jobs_crm_keys_truncate
  before truncate on public.jobs_crm_keys
  for each statement execute function public.refuse_unlogged_config_change();
