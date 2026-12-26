-- A claimed invite still waiting for the new account to sign in.
insert into invite_registration.claims(invite_id, account_id)
select id, '00000000-0000-4000-8000-000000000002'
from public.invites where token = 'rows-local-member-link-01';
