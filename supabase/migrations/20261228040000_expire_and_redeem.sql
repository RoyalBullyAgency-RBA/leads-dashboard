-- Existing links retain their original creation time. Only the database supplies
-- the instant for access checks, including direct calls to join_team.
create function public.invite_active(created timestamptz, checked_at timestamptz)
  returns boolean language sql immutable strict set search_path = ''
  as $$ select checked_at - created < interval '24 hours' $$;

alter policy "Owners and admins read the links they may make"
  on public.invites using (
    public.may_manage(role) and public.invite_active(made_at, statement_timestamp())
  );

create or replace function public.invite_role(link text) returns public.team_role
  language sql stable security definer set search_path = ''
  as $$
    select i.role from public.invites i
    where i.token = link and public.invite_active(i.made_at, statement_timestamp())
  $$;

-- Recheck expiry after locking the invitation, including when Auth updates metadata.
create or replace function invite_registration.claim() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  invite public.invites%rowtype;
begin
  select i.* into invite from public.invites i
    where encode(sha256(convert_to(i.token, 'UTF8')), 'hex') =
      new.raw_app_meta_data ->> 'registration_invite'
    for update;
  if not found or not public.invite_active(invite.made_at, clock_timestamp()) then
    raise exception 'Invitation unavailable';
  end if;
  insert into invite_registration.claims(invite_id, account_id) values (invite.id, new.id);
  new.raw_app_meta_data := new.raw_app_meta_data - 'registration_invite';
  return new;
end $$;

create or replace function public.join_team(link text, name text) returns public.team_role
language plpgsql security definer set search_path = '' as $$
declare
  given public.team_role;
  issued timestamptz;
begin
  if not exists (select from auth.users where id=auth.uid() and email_confirmed_at is not null)
    then return null; end if;
  select i.role,i.made_at into given,issued from public.invites i where i.token=link for update;
  if not found or not public.invite_active(issued, clock_timestamp()) then return null; end if;
  if exists (select from invite_registration.claims c join public.invites i on i.id=c.invite_id
    where i.token=link and c.account_id<>auth.uid()) then return null; end if;
  -- An overlapping removal must never turn an existing membership into a fresh join.
  if public.my_role() is not null then return public.my_role(); end if;
  if exists (select from public.team_removals r
    where r.user_id=auth.uid() and r.removed_at >= issued) then return null; end if;
  insert into public.teammates(user_id,name,role)
    values (auth.uid(),btrim(join_team.name),given) on conflict (user_id) do nothing;
  if found then delete from public.invites i where i.token=link; end if;
  return public.my_role();
end $$;
