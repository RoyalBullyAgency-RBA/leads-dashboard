insert into public.pending_staff(user_id,email)
values ('00000000-0000-4000-8000-000000000002','pending@rows.local');
insert into public.staff(user_id,email)
values ('00000000-0000-4000-8000-000000000001','owner@rows.local') on conflict do nothing;
insert into public.team_removals(user_id)
values ('00000000-0000-4000-8000-000000000003');
