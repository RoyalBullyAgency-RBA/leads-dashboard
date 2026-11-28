-- Royal Bully staff only (#241). Until now every policy let any signed-in user in (access rules
-- deferred, #12), and the entry page let anyone create an account (#20), so anyone who found the
-- app could read every Client's data. Now a signed-in user sees and changes nothing unless they
-- are on the staff list.
--
-- - public.staff is the list: one row per account, added by a staff member on the Staff page
--   (through the staff-add edge function, which invites or creates the account) and removed there.
-- - public.is_staff() says whether the signed-in user is on it.
-- - Every public table gets a restrictive "Staff only" policy, which Postgres ANDs with the
--   table's own policies: those still say what a signed-in user may do, and this says only staff
--   may do it. A new table needs one too; the migration check fails a table without it.
-- - The Jobs CRM key's functions run as their owner, past row-level security, so each checks
--   is_staff() itself; so does the recordings bucket's policy.
--
-- The list starts empty here: who is on it is the owner's choice, added live through
-- query_database with this migration, never in the repo.

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- The account's email when added, shown on the Staff page.
  email text not null,
  added_at timestamptz not null default now(),
  -- The staff member who added them; null when added outside the app.
  added_by text
);
alter table public.staff enable row level security;
revoke all on public.staff from public, anon, authenticated;
-- The Staff page lists the staff and removes one; adding goes through the staff-add function.
grant select, delete on public.staff to authenticated;

-- Whether the signed-in user is on the staff list. It runs as its owner so that the staff table's
-- own policies, which call it, don't call themselves.
create function public.is_staff()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;
revoke all on function public.is_staff() from public, anon, authenticated;
grant execute on function public.is_staff() to authenticated;

create policy "Staff read the staff list" on public.staff
  for select to authenticated using (true);
-- Nobody removes themselves, so the list always keeps someone who can add people back.
create policy "Staff remove others from the staff list" on public.staff
  for delete to authenticated using (user_id <> auth.uid());

-- Adds an existing account to the staff list by its email and says which account, whether it was
-- new to the list, and whether its email is confirmed: an invite that was never accepted leaves it
-- unconfirmed, and staff-add sends the invite again. No row when no account has that email. The
-- staff-add function calls it after checking that the caller is staff, and creates or invites the
-- account first when needed.
create function public.add_staff(person_email text, added_by text)
returns table (staff_user uuid, added boolean, confirmed boolean)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  found uuid;
  is_confirmed boolean;
  inserted integer;
begin
  select u.id, u.email_confirmed_at is not null into found, is_confirmed from auth.users u
    where lower(u.email) = lower(btrim(person_email))
    limit 1;
  if found is null then
    return;
  end if;
  insert into public.staff (user_id, email, added_by)
    select u.id, u.email, add_staff.added_by from auth.users u where u.id = found
    on conflict on constraint staff_pkey do nothing;
  get diagnostics inserted = row_count;
  return query select found, inserted > 0, is_confirmed;
end;
$$;
revoke all on function public.add_staff(text, text) from public, anon, authenticated;
grant execute on function public.add_staff(text, text) to service_role;

-- Only staff, on every public table, whatever the table's own policies allow.
create policy "Staff only" on public.callsling_api_rows as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_companies as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_connection as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_deliveries as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_numbers as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_recording_tries as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_recordings as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_sync as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.callsling_sync_tickets as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.client_contacts as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.client_domains as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.client_recipient_added as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.clients as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.config_changes as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.facade_phone_ring_tos as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.global_recipients_off as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.global_settings as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.health as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.health_changes as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.jobs as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.jobs_crm_keys as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.recipients as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff only" on public.staff as restrictive
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

-- The Jobs CRM key's functions (*_jobs_crm.sql), as they were, refusing anyone not on the staff
-- list. Replacing a function keeps its grants.
create or replace function public.set_jobs_crm_key(client uuid, jobs_crm_key text)
returns table (set_at timestamptz, set_by text)
language plpgsql volatile security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  typed text := btrim(jobs_crm_key);
begin
  if not public.is_staff() then
    raise exception 'Only Royal Bully staff can do this.' using errcode = '42501';
  end if;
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

create or replace function public.remove_jobs_crm_key(client uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Only Royal Bully staff can do this.' using errcode = '42501';
  end if;
  delete from public.jobs_crm_keys where client_id = client;
end;
$$;

create or replace function public.jobs_crm_key_set(client uuid)
returns table (set_at timestamptz, set_by text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Only Royal Bully staff can do this.' using errcode = '42501';
  end if;
  return query select k.set_at, k.set_by from public.jobs_crm_keys k where k.client_id = client;
end;
$$;

-- The recordings bucket (*_callsling_recordings.sql): only staff play a recording. Where there is
-- no storage schema (the migration check's throwaway Postgres), there is no bucket.
do $storage$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'No storage schema here, so there is no recordings bucket';
    return;
  end if;
  execute 'drop policy if exists "Signed-in users play CallSling recordings" on storage.objects';
  execute 'drop policy if exists "Staff play CallSling recordings" on storage.objects';
  execute $policy$
    create policy "Staff play CallSling recordings" on storage.objects
      for select to authenticated
      using (bucket_id = 'callsling-recordings' and (select public.is_staff()))
  $policy$;
end;
$storage$;
