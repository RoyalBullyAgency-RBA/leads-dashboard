-- The caller's preflight is advisory. Serialize on the live invite inside
-- the Auth transaction so revocation and failed inserts cannot leave stale claims.
create schema invite_registration;
revoke all on schema invite_registration from public, anon, authenticated;
create table invite_registration.claims (
  invite_id uuid primary key references public.invites(id) on delete cascade,
  account_id uuid not null
);
alter table invite_registration.claims enable row level security;

create function invite_registration.claim() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  invite public.invites%rowtype;
begin
  select i.* into invite from public.invites i
    where encode(sha256(convert_to(i.token, 'UTF8')), 'hex') =
      new.raw_app_meta_data ->> 'registration_invite'
    for update;
  if not found then
    raise exception 'Invitation unavailable';
  end if;
  insert into invite_registration.claims(invite_id, account_id) values (invite.id, new.id);
  new.raw_app_meta_data := new.raw_app_meta_data - 'registration_invite';
  return new;
end $$;
revoke all on function invite_registration.claim() from public, anon, authenticated;
create trigger claim_registration_invite before insert or update of raw_app_meta_data on auth.users
  for each row when (new.raw_app_meta_data ? 'registration_invite')
  execute function invite_registration.claim();
