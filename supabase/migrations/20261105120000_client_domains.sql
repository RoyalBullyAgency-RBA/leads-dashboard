-- A Client's domains, and who to ask before changing one (#111, spec #102 stories 8, 40-43).
--
-- Each domain has its name, the Client it belongs to, its role (Client site, Facade domain, or
-- both), who owns it, who controls its DNS and where its mail is hosted: each Royal Bully, the
-- Client, another company named, or not known yet. A name is one Client's, so a Message's Client
-- can be found by the domain it was sent to; one another Client already has is refused naming that
-- Client. Catch-all isn't stored: it is on for every Facade domain (#102, story 37). A Client's
-- Client sites are its domains with a Client-site role. The records a domain should have aren't
-- stored (story 42).
--
-- Signed-in users add, change and remove a Client's domains on its config page; a domain isn't
-- moved to another Client there. Access rules stay deferred (#12): anyone signed in may. Every
-- change is in the Client's History (*_config_history.sql): a domain arriving at a Client, added
-- or moved from another, is logged with each of its values in one entry, and one leaving with each
-- of its values in its removal; within one Client, each field is logged before and after, under
-- the domain's name. A truncate, which fires no row trigger, is refused.

create table public.client_domains (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  -- Lowercase, with no scheme or path: "flyingcow.com".
  name text not null unique
    check (name ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$'),
  role text not null check (role in ('client_site', 'facade_domain', 'both')),
  -- Each "who" is Royal Bully, the Client, or another company, which is then named; null is not
  -- known yet.
  owner text check (owner in ('royal_bully', 'client', 'other')),
  owner_company text,
  dns_control text check (dns_control in ('royal_bully', 'client', 'other')),
  dns_company text,
  mail_host text check (mail_host in ('royal_bully', 'client', 'other')),
  mail_company text,
  created_at timestamptz not null default now(),
  check (case when owner = 'other' then nullif(btrim(owner_company), '') is not null
    else owner_company is null end),
  check (case when dns_control = 'other' then nullif(btrim(dns_company), '') is not null
    else dns_company is null end),
  check (case when mail_host = 'other' then nullif(btrim(mail_company), '') is not null
    else mail_company is null end),
  -- History says another company by its name, so it never reads as a fixed choice (review 1, F1).
  check (lower(regexp_replace(btrim(owner_company), '\s+', ' ', 'g'))
    not in ('royal bully', 'the client', 'none yet')),
  check (lower(regexp_replace(btrim(dns_company), '\s+', ' ', 'g'))
    not in ('royal bully', 'the client', 'none yet')),
  check (lower(regexp_replace(btrim(mail_company), '\s+', ' ', 'g'))
    not in ('royal bully', 'the client', 'none yet'))
);
alter table public.client_domains enable row level security;
create policy "Signed-in users read domains" on public.client_domains
  for select to authenticated using (true);
create policy "Signed-in users add domains" on public.client_domains
  for insert to authenticated with check (true);
create policy "Signed-in users change domains" on public.client_domains
  for update to authenticated using (true) with check (true);
create policy "Signed-in users remove domains" on public.client_domains
  for delete to authenticated using (true);
revoke all on public.client_domains from public, anon, authenticated;
grant select, delete on public.client_domains to authenticated;
grant insert (client_id, name, role, owner, owner_company, dns_control, dns_company, mail_host,
    mail_company),
  update (name, role, owner, owner_company, dns_control, dns_company, mail_host, mail_company)
  on public.client_domains to authenticated;

-- A name another domain has is refused naming its Client, whoever writes it; the unique
-- constraint stays as the guard. Two writes of one name wait their turn on it, so the second sees
-- the first once it commits and is refused naming its Client too, not by the constraint alone
-- (review 1, F3).
create function public.refuse_taken_domain()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  holder text;
begin
  perform pg_advisory_xact_lock(hashtextextended('client_domains.name:' || new.name, 0));
  select c.name into holder
  from public.client_domains d join public.clients c on c.id = d.client_id
  where d.name = new.name
    and d.id <> case when tg_op = 'UPDATE' then old.id else new.id end;
  if found then
    raise exception using errcode = 'unique_violation',
      message = format('%s is already %s''s domain.', new.name, holder);
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_taken_domain() from public, anon, authenticated;
create trigger refuse_taken_domain
  before insert or update of name on public.client_domains
  for each row execute function public.refuse_taken_domain();

-- How History says a domain's role and each "who": "Client site and Facade domain"; "Royal
-- Bully", "the Client", the company named, or "none yet".
create function public.domain_role_text(role text)
returns text
language sql immutable
set search_path = ''
as $$
  select case role when 'client_site' then 'Client site' when 'facade_domain' then 'Facade domain'
    else 'Client site and Facade domain' end
$$;
create function public.domain_party_text(party text, company text)
returns text
language sql immutable
set search_path = ''
as $$
  select case party when 'royal_bully' then 'Royal Bully' when 'client' then 'the Client'
    when 'other' then company else 'none yet' end
$$;
revoke all on function public.domain_role_text(text) from public, anon, authenticated;
revoke all on function public.domain_party_text(text, text) from public, anon, authenticated;

create function public.log_client_domain_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  moved boolean := tg_op = 'UPDATE'
    and (old.client_id is distinct from new.client_id or old.id is distinct from new.id);
  -- Each field, as the old and the new row have it. Whether one changed is read from the
  -- stored values, not from how History says them (review 1, F1).
  fields text[] := array['domain_role', 'domain_owner', 'domain_dns', 'domain_mail'];
  changed boolean[];
  was text[];
  now_is text[];
begin
  if tg_op = 'DELETE' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'client_domains', old.id::text, 'domain', 'removed',
        old.name || ' (' || public.domain_role_text(old.role)
          || '; owner: ' || public.domain_party_text(old.owner, old.owner_company)
          || '; DNS: ' || public.domain_party_text(old.dns_control, old.dns_company)
          || '; mail: ' || public.domain_party_text(old.mail_host, old.mail_company) || ')',
        who);
  end if;
  if tg_op = 'INSERT' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'client_domains', new.id::text, 'domain', 'added',
        new.name || ' (' || public.domain_role_text(new.role)
          || '; owner: ' || public.domain_party_text(new.owner, new.owner_company)
          || '; DNS: ' || public.domain_party_text(new.dns_control, new.dns_company)
          || '; mail: ' || public.domain_party_text(new.mail_host, new.mail_company) || ')',
        who);
  elsif tg_op = 'UPDATE' then
    if old.name is distinct from new.name then
      insert into public.config_changes
        (client_id, table_name, row_id, field, change, before, after, changed_by)
        values (new.client_id, 'client_domains', new.id::text, 'domain', 'changed', old.name,
          new.name, who);
    end if;
    was := array[public.domain_role_text(old.role),
      public.domain_party_text(old.owner, old.owner_company),
      public.domain_party_text(old.dns_control, old.dns_company),
      public.domain_party_text(old.mail_host, old.mail_company)];
    now_is := array[public.domain_role_text(new.role),
      public.domain_party_text(new.owner, new.owner_company),
      public.domain_party_text(new.dns_control, new.dns_company),
      public.domain_party_text(new.mail_host, new.mail_company)];
    changed := array[old.role is distinct from new.role,
      (old.owner, old.owner_company) is distinct from (new.owner, new.owner_company),
      (old.dns_control, old.dns_company) is distinct from (new.dns_control, new.dns_company),
      (old.mail_host, old.mail_company) is distinct from (new.mail_host, new.mail_company)];
    for i in 1 .. array_length(fields, 1) loop
      if changed[i] then
        insert into public.config_changes
          (client_id, table_name, row_id, field, change, before, after, changed_by)
          values (new.client_id, 'client_domains', new.id::text, fields[i], 'changed',
            old.name || ' (' || was[i] || ')', new.name || ' (' || now_is[i] || ')', who);
      end if;
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public.log_client_domain_change() from public, anon, authenticated;
create trigger log_client_domain_change
  after insert or update or delete on public.client_domains
  for each row execute function public.log_client_domain_change();

create trigger refuse_client_domains_truncate
  before truncate on public.client_domains
  for each statement execute function public.refuse_unlogged_config_change();
