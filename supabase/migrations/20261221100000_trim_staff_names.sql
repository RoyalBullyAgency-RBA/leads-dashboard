create or replace function public.bridge_staff(approved jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inserted integer;
  -- Match String.trim() in the team and account forms, independent of database locale.
  whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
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
    select a.user_id,btrim(a.name, whitespace),a.role,p.added_at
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
