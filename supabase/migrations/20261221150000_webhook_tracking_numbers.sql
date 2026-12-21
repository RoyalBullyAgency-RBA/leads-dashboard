-- Mirror main's delivery trigger only in the isolated legacy schema.
do $install$
begin
  if not exists (select from pg_policies where schemaname='public'
    and tablename='callsling_deliveries' and policyname='legacy_read')
    or to_regprocedure('public.record_callsling_number()') is not null then return; end if;

create function public.record_callsling_number()
returns trigger
language plpgsql security definer
set search_path = ''
set lock_timeout = '100ms'
as $$
declare
  seen_number_id text;
  seen_phone_number text;
  seen_company_id text;
begin
  -- Read inside the block, so the handler below covers it too.
  seen_number_id := nullif(btrim(new.payload #>> '{call,tracking_number_id}'), '');
  seen_phone_number := nullif(btrim(new.payload #>> '{call,tracking_phone_number}'), '');
  seen_company_id := nullif(nullif(btrim(new.payload #>> '{call,company,company_id}'), ''), '0');
  if seen_number_id is not null and seen_phone_number is not null
    and not exists (
      select 1 from public.callsling_numbers n where n.tracking_number_id = seen_number_id
    ) then
    insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
      values (seen_number_id, seen_phone_number, seen_company_id)
      on conflict (tracking_number_id) do nothing;
  elsif seen_number_id is not null and seen_company_id is not null then
    update public.callsling_numbers n
      set company_id = seen_company_id
      where n.tracking_number_id in (
          select l.tracking_number_id
          from public.callsling_numbers l
          where l.tracking_number_id = seen_number_id
            and l.company_id is null
          for update skip locked
        )
        and n.company_id is null;
  end if;
  return null;
-- A delivery is the record and must never be refused over this, so a failure is only logged.
exception when others then
  raise warning 'Could not record the CallSling number of delivery %: %', new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.record_callsling_number() from public, anon, authenticated;
create trigger record_callsling_number
  after insert on public.callsling_deliveries
  for each row execute function public.record_callsling_number();
end $install$;
