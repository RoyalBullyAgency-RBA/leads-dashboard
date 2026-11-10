-- A Client's platform links (#191, spec #186 stories 26–29, 42): its Twilio subaccount (by SID),
-- its GHL location (by ID) and its Vapi assistant (by ID), each typed once on its config page.
--
-- A Client has at most one link per platform. A link is either the platform's ID or None with a
-- reason ("not in GHL"); a Client with no row for a platform is None yet. A blank ID or reason is
-- refused, so each state has one spelling. An ID's shape is checked, so a pasted Auth token or
-- another platform's ID is never stored as one: a Twilio subaccount SID is "AC" and 32 lowercase
-- hex digits, a Vapi assistant ID a lowercase UUID, a GHL location ID letters and digits.
--
-- The same ID can't be linked to two Clients: the unique index refuses it, and a trigger before it
-- refuses it naming the Client that has it, so the page can say whose it is. CallSling's company
-- links stay in callsling_companies as they are.
--
-- Signed-in users add, change and clear a link on the config page; clearing removes the row, back
-- to None yet. The browser names the Client and platform when it adds one and later changes only
-- the ID or reason, so a link never moves to another Client or platform from the app. Access rules
-- stay deferred (#12): anyone signed in may. The anon role gets nothing.
--
-- Each change is logged in the Client's History, as a business detail is
-- (*_client_business_details.sql): the field is the link ("ghl_location"), before and after are
-- the ID or "None (<reason>)", and None yet is empty. A link moved to another Client or platform
-- outside the app is logged as cleared on one and set on the other. A truncate, which fires no row
-- trigger, is refused.

create table public.client_platform_links (
  client_id uuid not null references public.clients (id),
  platform text not null check (platform in ('twilio', 'ghl', 'vapi')),
  external_id text,
  none_reason text check (btrim(none_reason) <> ''),
  primary key (client_id, platform),
  -- A link is an ID or None with a reason, never both or neither.
  check ((external_id is null) <> (none_reason is null)),
  check (
    external_id is null
    or (platform = 'twilio' and external_id ~ '^AC[0-9a-f]{32}$')
    or (platform = 'ghl' and external_id ~ '^[A-Za-z0-9]+$')
    or (platform = 'vapi'
      and external_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  )
);
create unique index client_platform_links_one_client_per_id
  on public.client_platform_links (platform, external_id);

alter table public.client_platform_links enable row level security;
create policy "Signed-in users read platform links" on public.client_platform_links
  for select to authenticated using (true);
create policy "Signed-in users add platform links" on public.client_platform_links
  for insert to authenticated with check (true);
create policy "Signed-in users change platform links" on public.client_platform_links
  for update to authenticated using (true) with check (true);
create policy "Signed-in users clear platform links" on public.client_platform_links
  for delete to authenticated using (true);
revoke all on public.client_platform_links from public, anon, authenticated;
grant select, insert (client_id, platform, external_id, none_reason),
  update (external_id, none_reason), delete
  on public.client_platform_links to authenticated;

-- What the platform calls the link, for a refusal.
create function public.platform_link_name(platform text)
returns text
language sql immutable
set search_path = ''
as $$
  select case platform
    when 'twilio' then 'Twilio subaccount'
    when 'ghl' then 'GHL location'
    when 'vapi' then 'Vapi assistant'
  end
$$;
revoke all on function public.platform_link_name(text) from public, anon, authenticated;

-- An ID another Client already has is refused, naming that Client. Security definer, so the
-- refusal can read the other link and its Client's name whatever the writer may read. The unique
-- index stays the last word, for two writes at once.
create function public.refuse_shared_platform_link()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  holder text;
begin
  if new.external_id is null then
    return new;
  end if;
  select c.name into holder
    from public.client_platform_links l join public.clients c on c.id = l.client_id
    where l.platform = new.platform and l.external_id = new.external_id
      -- Not the row being written itself, as it was before a move.
      and (tg_op = 'INSERT' or (l.client_id, l.platform) <> (old.client_id, old.platform));
  if holder is not null then
    raise exception using
      errcode = '23505',
      message = format('%s %s is already linked to %s.',
        public.platform_link_name(new.platform), new.external_id, holder);
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_shared_platform_link() from public, anon, authenticated;
create trigger refuse_shared_platform_link
  before insert or update on public.client_platform_links
  for each row execute function public.refuse_shared_platform_link();

-- A link set, changed or cleared; one moved to another Client or platform is cleared on one and
-- set on the other.
create function public.log_platform_link_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  was text;
  now_is text;
  moved boolean := tg_op = 'UPDATE'
    and (old.client_id is distinct from new.client_id or old.platform is distinct from new.platform);
begin
  if tg_op <> 'INSERT' then
    was := coalesce(old.external_id, 'None (' || old.none_reason || ')');
  end if;
  if tg_op <> 'DELETE' then
    now_is := coalesce(new.external_id, 'None (' || new.none_reason || ')');
  end if;
  if tg_op = 'DELETE' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'client_platform_links', old.platform, old.platform || '_link',
        'changed', was, who);
  end if;
  if tg_op = 'INSERT' or moved then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'client_platform_links', new.platform, new.platform || '_link',
        'changed', now_is, who);
  elsif tg_op = 'UPDATE' and was is distinct from now_is then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'client_platform_links', new.platform, new.platform || '_link',
        'changed', was, now_is, who);
  end if;
  return null;
end;
$$;
revoke all on function public.log_platform_link_change() from public, anon, authenticated;
create trigger log_platform_link_change
  after insert or update or delete on public.client_platform_links
  for each row execute function public.log_platform_link_change();

create trigger refuse_client_platform_links_truncate
  before truncate on public.client_platform_links
  for each statement execute function public.refuse_unlogged_config_change();
