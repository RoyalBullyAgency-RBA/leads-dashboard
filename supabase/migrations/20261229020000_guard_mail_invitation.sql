-- A preview can run new code against an older database. Only advertise
-- valid roles while the reservation trigger is actually enabled.
create function public.mail_invite_role(link text) returns public.team_role
language sql stable security definer set search_path = '' as $$
  select public.invite_role(link)
  where exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'auth.users'::regclass and tgname = 'reserve_mail_invitation'
      and tgfoid = pg_catalog.to_regprocedure('invite_registration.reserve_mail_invite()')
      and tgenabled in ('O','A')
  )
$$;
revoke all on function public.mail_invite_role(text) from public;
grant execute on function public.mail_invite_role(text) to anon, authenticated;
