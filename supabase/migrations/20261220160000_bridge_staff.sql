-- Match main's staff_only migration when rehearsing on an empty rebuild.
create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  added_at timestamptz not null default now(),
  added_by text
);
alter table public.staff enable row level security;
revoke all on public.staff from public, anon, authenticated;
grant select, delete on public.staff to authenticated;

-- Legacy service clients read staff with RLS bypassed. Keep unapproved identities
-- separate, retaining the original audit fields until explicitly reconciled.
create table public.pending_staff (like public.staff including defaults including indexes);
alter table public.pending_staff enable row level security;
revoke all on public.pending_staff from public, anon, authenticated;

create table public.team_removals (
  user_id uuid primary key,
  removed_at timestamptz not null default clock_timestamp()
);
alter table public.team_removals enable row level security;
revoke all on public.team_removals from public, anon, authenticated;

create or replace function public.my_role() returns public.team_role
language sql stable security definer set search_path = '' as $$
  select t.role from public.teammates t join auth.users u on u.id = t.user_id
  where t.user_id = auth.uid() and u.email_confirmed_at is not null
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_role() is not null and exists (
    select from public.staff where user_id = auth.uid()
  )
$$;
revoke all on function public.is_staff() from public, anon, authenticated;
grant execute on function public.is_staff() to authenticated;

create policy "Verified teammates only" on public.teammates as restrictive
  for all to authenticated using ((select public.my_role()) is not null);

drop policy if exists "Staff read the staff list" on public.staff;
drop policy if exists "Staff remove others from the staff list" on public.staff;
create policy "Staff read their membership and managers read the list" on public.staff
  for select to authenticated using ((select public.is_staff()) and
    (user_id = auth.uid() or (select public.my_role()) in ('admin','owner')));

create function public.can_remove_staff(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target <> auth.uid() and exists (
    select from public.teammates where user_id = target and public.may_manage(role)
  )
$$;
revoke all on function public.can_remove_staff(uuid) from public, anon, authenticated;
grant execute on function public.can_remove_staff(uuid) to authenticated;
create policy "Managers remove permitted staff" on public.staff
  for delete to authenticated using (public.can_remove_staff(user_id));

-- The old email-only RPC has no approved UUID or role.
do $$
begin
  if to_regprocedure('public.add_staff(text,text)') is not null then
    revoke execute on function public.add_staff(text,text) from service_role;
  end if;
end $$;

with pending as (
  delete from public.staff s where not exists (
    select from public.teammates t where t.user_id = s.user_id
  ) returning *
)
insert into public.pending_staff select * from pending;

insert into public.staff(user_id,email,added_at)
select t.user_id,u.email,t.joined_at from public.teammates t join auth.users u on u.id=t.user_id
where u.email_confirmed_at is not null on conflict do nothing;

create function public.stage_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.teammates where user_id=new.user_id) then
    insert into public.pending_staff values (new.*);
    return null;
  end if;
  return new;
end $$;
create trigger stage_staff before insert on public.staff
  for each row execute function public.stage_staff();

create function public.sync_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.staff(user_id,email,added_at,added_by)
      select u.id,u.email,coalesce(p.added_at,new.joined_at),p.added_by
      from auth.users u left join public.pending_staff p on p.user_id=u.id
      where u.id=new.user_id and u.email_confirmed_at is not null;
    if not found then raise exception 'Verify the account first.'; end if;
    delete from public.pending_staff where user_id=new.user_id;
  elsif tg_table_name = 'teammates' then
    insert into public.team_removals(user_id) values (old.user_id)
      on conflict (user_id) do update set removed_at=clock_timestamp();
    delete from public.staff where user_id=old.user_id;
  elsif exists (select from public.teammates where user_id=old.user_id) then
    if auth.uid() is not null then
      perform public.remove_teammate(old.user_id);
    else
      delete from public.teammates where user_id=old.user_id;
    end if;
  end if;
  return null;
end $$;
create trigger mirror_team after insert or delete on public.teammates
  for each row execute function public.sync_membership();
create trigger mirror_staff after delete on public.staff
  for each row execute function public.sync_membership();

create function public.bridge_staff(approved jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inserted integer;
begin
  if approved is null or (select count(*) from jsonb_array_elements(approved) a
      where a->>'role'='owner') <> 1 then
    raise exception 'Approve exactly one Owner.';
  end if;
  insert into public.teammates(user_id,name,role,joined_at)
    select a.user_id,btrim(a.name),a.role,p.added_at
    from jsonb_to_recordset(approved) a(user_id uuid,name text,role public.team_role)
    join public.pending_staff p on p.user_id=a.user_id
    join auth.users u on u.id=a.user_id
    where u.email_confirmed_at is not null and lower(u.email)=lower(p.email)
    for update of p,u;
  get diagnostics inserted = row_count;
  if inserted <> jsonb_array_length(approved) then
    raise exception 'Reconcile missing, changed or unconfirmed staff identities.';
  end if;
end $$;
revoke all on function public.bridge_staff(jsonb) from public, anon, authenticated;
grant execute on function public.bridge_staff(jsonb) to service_role;

create or replace function public.join_team(link text, name text) returns public.team_role
language plpgsql security definer set search_path = '' as $$
declare
  given public.team_role;
  issued timestamptz;
begin
  if not exists (select from auth.users where id=auth.uid() and email_confirmed_at is not null)
    then return null; end if;
  select i.role,i.made_at into given,issued from public.invites i where i.token=link for share;
  if not found then return null; end if;
  -- An overlapping removal must never turn an existing membership into a fresh join.
  if public.my_role() is not null then return public.my_role(); end if;
  if exists (select from public.team_removals r
    where r.user_id=auth.uid() and r.removed_at >= issued) then return null; end if;
  insert into public.teammates(user_id,name,role)
    values (auth.uid(),btrim(join_team.name),given) on conflict (user_id) do nothing;
  return public.my_role();
end $$;

drop policy if exists "Staff play CallSling recordings" on storage.objects;
create policy "Staff play CallSling recordings" on storage.objects
  for select to authenticated using (bucket_id='callsling-recordings' and (select public.is_staff()));
