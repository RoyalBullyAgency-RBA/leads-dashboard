create or replace function public.bridge_staff(approved jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inserted integer;
begin
  if approved is null or (select count(*) from jsonb_array_elements(approved) a
      where a->>'role'='owner') <> 1 then
    raise exception 'Approve exactly one Owner.';
  end if;
  -- Serialize with both other cutovers and ordinary membership writes. The
  -- approval list supplies a new Owner, so an existing one is a conflict.
  lock table public.teammates in share row exclusive mode;
  if exists (select from public.teammates where role = 'owner') then
    raise exception 'Reconcile the existing Owner before cutover.';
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
-- Storage sets this operation for each request. Signing also requires SELECT,
-- but its bearer URL would skip membership checks on subsequent requests.
alter policy "Staff play CallSling recordings" on storage.objects using (
  bucket_id = 'callsling-recordings'
  and (select current_setting('storage.operation', true)) = 'storage.object.get_authenticated'
  and (select public.is_staff())
);
