-- A Client's business details, and whether Royal Bully still works for it (#109, spec #102
-- stories 6–9, 11–12, 15).
--
-- Each Client gains: active (true unless marked otherwise), its trade, its service area and its
-- owner's name. A detail nobody has typed is null, which the config page shows as "None yet"; a
-- blank one is refused, so empty has one spelling. Signed-in users change them on the config page,
-- through the update grant they already have on Clients (*_clients.sql). An inactive Client's
-- Messages are still captured and kept: nothing here touches routing. Its flag stays as it is.
--
-- Each change is logged in the Client's History, as its name and flag are (*_config_history.sql):
-- whether it is active as "active" or "inactive", the others as typed. A Client added inactive or
-- with a detail is logged with each, after its name.

alter table public.clients
  add column active boolean not null default true,
  add column trade text check (btrim(trade) <> ''),
  add column service_area text check (btrim(service_area) <> ''),
  add column owner_name text check (btrim(owner_name) <> '');

-- A Client added, renamed, its flag set or cleared, marked active or inactive, or a business
-- detail set, changed or cleared; what it is added with included.
create or replace function public.log_client_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  was_active text;
  is_active text := case when new.active then 'active' else 'inactive' end;
begin
  if tg_op = 'INSERT' then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.id, 'clients', new.id::text, 'name', 'added', new.name, who);
    if new.flag is not null then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, after, changed_by)
        values (new.id, 'clients', new.id::text, 'flag', 'changed', new.flag, who);
    end if;
    if not new.active then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, after, changed_by)
        values (new.id, 'clients', new.id::text, 'active', 'changed', is_active, who);
    end if;
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      select new.id, 'clients', new.id::text, d.field, 'changed', d.value, who
      from (values (1, 'trade', new.trade), (2, 'service_area', new.service_area),
                   (3, 'owner_name', new.owner_name)) as d (n, field, value)
      where d.value is not null
      order by d.n;
    return null;
  end if;
  was_active := case when old.active then 'active' else 'inactive' end;
  if old.name is distinct from new.name then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'name', 'changed', old.name, new.name, who);
  end if;
  if old.flag is distinct from new.flag then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'flag', 'changed', old.flag, new.flag, who);
  end if;
  if old.active is distinct from new.active then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.id, 'clients', new.id::text, 'active', 'changed', was_active, is_active, who);
  end if;
  insert into public.config_changes
    (client_id, table_name, row_id, field, change, before, after, changed_by)
    select new.id, 'clients', new.id::text, d.field, 'changed', d.before, d.after, who
    from (values (1, 'trade', old.trade, new.trade),
                 (2, 'service_area', old.service_area, new.service_area),
                 (3, 'owner_name', old.owner_name, new.owner_name)) as d (n, field, before, after)
    where d.before is distinct from d.after
    order by d.n;
  return null;
end;
$$;
revoke all on function public.log_client_change() from public, anon, authenticated;
