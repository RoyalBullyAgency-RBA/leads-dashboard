-- Only Auth's initial invitation insert can reserve a link. A subsequent edit
-- to user metadata must never be able to claim another invitation.
create function invite_registration.reserve_mail_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  invitation public.invites%rowtype;
begin
  select i.* into invitation from public.invites i
  where encode(sha256(convert_to(i.token, 'UTF8')), 'hex') =
    new.raw_user_meta_data ->> 'mail_invitation'
  for update;
  if not found or not public.invite_active(invitation.made_at, clock_timestamp()) then
    raise exception 'Invitation unavailable';
  end if;
  insert into invite_registration.claims(invite_id, account_id) values (invitation.id, new.id);
  new.raw_user_meta_data := new.raw_user_meta_data - 'mail_invitation';
  return new;
end $$;
revoke all on function invite_registration.reserve_mail_invite() from public, anon, authenticated;
create trigger reserve_mail_invitation before insert on auth.users
  for each row when (new.raw_user_meta_data ? 'mail_invitation')
  execute function invite_registration.reserve_mail_invite();

-- After password setup only the confirmed account can find its unredeemed link.
create function public.pending_mail_invite() returns text
language sql stable security definer set search_path = '' as $$
  select i.token from invite_registration.claims c
  join public.invites i on i.id = c.invite_id
  join auth.users u on u.id = c.account_id
  where u.id = auth.uid() and u.email_confirmed_at is not null
    and public.invite_active(i.made_at,statement_timestamp())
    and public.my_role() is null
  order by i.made_at desc, i.id limit 1
$$;
revoke all on function public.pending_mail_invite() from public, anon;
grant execute on function public.pending_mail_invite() to authenticated;
