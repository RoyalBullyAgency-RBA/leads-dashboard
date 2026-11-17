-- Facade email copies (#200, spec #199): every email to a Facade email, as our mail server hands
-- the app a copy next to its forward (facade-email/), kept exactly as received with its envelope
-- recipient, and tied to its Client by the address it was sent to. The facade-email-copy function
-- is the only writer, through store_facade_email_copy() and record_facade_email_refusal(); both
-- record Health's Facade email copy row, as does its timer (*_facade_email_copies_timer.sql).
--
-- Read-only from the browser: anyone signed in reads the copies, and no one signed in writes them.
-- The intake's last refusal isn't readable at all; Health shows it. The anon role gets nothing.

create table public.facade_email_copies (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  -- The exact address the server delivered to, a made-up one at a catch-all included.
  envelope_recipient text not null check (envelope_recipient like '%_@_%'),
  -- Null when no Client's Facade email matches it; Health counts those.
  client_id uuid references public.clients (id),
  -- The raw bytes' SHA-256, hex.
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes integer not null check (size_bytes > 0),
  -- The message as received, or, for a large one, where it is in the facade-email-copies bucket.
  raw bytea,
  storage_path text,
  check ((raw is null) <> (storage_path is null)),
  check (raw is null or octet_length(raw) = size_bytes)
);
-- A copy is its bytes and the address they went to: the server's retry is the same copy, and the
-- same message to two Facade addresses is two.
create unique index facade_email_copies_once
  on public.facade_email_copies (sha256, lower(envelope_recipient));
create index facade_email_copies_client on public.facade_email_copies (client_id, received_at desc);
create index facade_email_copies_newest on public.facade_email_copies (received_at desc);
alter table public.facade_email_copies enable row level security;
create policy "Signed-in users read Facade email copies" on public.facade_email_copies
  for select to authenticated using (true);
revoke all on public.facade_email_copies from public, anon, authenticated;
grant select on public.facade_email_copies to authenticated;

-- The intake's last refusal, as callsling_connection keeps the webhook's, and its last accepted
-- request: a retry of a kept copy keeps nothing new but is still a success after a refusal. One row.
create table public.facade_email_intake (
  id boolean primary key default true check (id),
  last_accepted_at timestamptz,
  last_refused_at timestamptz,
  last_refused_reason text
);
insert into public.facade_email_intake (id) values (true);
alter table public.facade_email_intake enable row level security;
revoke all on public.facade_email_intake from public, anon, authenticated;

-- The Client an address belongs to: the Client with that Facade email, or else the one Client
-- whose Facade emails use its domain (a catch-all's made-up address). A domain two Clients use
-- names neither.
create function public.facade_email_client(address text)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  with facades as (
    select distinct client_id, lower(btrim(value)) as email
      from public.client_contacts
      where kind = 'facade_email'
  ),
  exact as (
    select client_id from facades where email = lower(btrim(address))
  ),
  by_domain as (
    select distinct client_id from facades
      where split_part(email, '@', 2) = split_part(lower(btrim(address)), '@', 2)
  )
  select coalesce(
    (select client_id from exact limit 1),
    (select client_id from by_domain where (select count(*) from by_domain) = 1)
  );
$$;
revoke all on function public.facade_email_client(text) from public, anon, authenticated;

-- Health's Facade email copy row: when the last copy arrived, the last refusal, and the copies to
-- domains no Client's Facade email uses. Information while copies arrive; amber while the latest
-- request was refused (a refusal after the last accepted one, a repeat included), or while a copy in the last 7 days went to an unknown domain, so a missing
-- config is noticed and clears once it stops. The daily test message (#199) makes it red later.
create function public.check_facade_email_health()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  intake public.facade_email_intake;
  last_copy public.facade_email_copies;
  unknown_count bigint;
  last_unknown public.facade_email_copies;
  copy_text text;
  refusal_text text;
  unknown_text text;
  status text := 'info';
begin
  select * into intake from public.facade_email_intake where id;
  select * into last_copy from public.facade_email_copies order by received_at desc, id limit 1;
  select count(*) into unknown_count from public.facade_email_copies where client_id is null;
  select * into last_unknown from public.facade_email_copies
    where client_id is null order by received_at desc, id limit 1;

  copy_text := case when last_copy.id is null then 'No copy received yet.'
    else format('Last copy %s, to %s.', public.health_time(last_copy.received_at), last_copy.envelope_recipient) end;
  refusal_text := case when intake.last_refused_at is null then 'None refused.'
    else format('Last refusal %s: %s.', public.health_time(intake.last_refused_at),
      coalesce(intake.last_refused_reason, 'no reason recorded')) end;
  unknown_text := case when unknown_count = 0 then 'None to an unknown domain.'
    else format('%s to a domain no Client''s Facade email uses, the latest %s, to %s.',
      case when unknown_count = 1 then '1 copy' else unknown_count || ' copies' end,
      public.health_time(last_unknown.received_at), last_unknown.envelope_recipient) end;

  if intake.last_refused_at is not null
      and (intake.last_accepted_at is null or intake.last_refused_at > intake.last_accepted_at)
    or last_unknown.received_at > now() - interval '7 days' then
    status := 'warn';
  end if;

  perform public.record_health(jsonb_build_array(jsonb_build_object(
    'system', 'facade-email', 'key', 'copy', 'status', status,
    'message', concat_ws(' ', copy_text, refusal_text, unknown_text))));
end;
$$;
revoke all on function public.check_facade_email_health() from public, anon, authenticated;
grant execute on function public.check_facade_email_health() to service_role;

-- Keeps a copy, tied to its Client; 'repeat' when the same copy is already kept, which changes
-- nothing but when the intake last accepted a request. Either way it is kept once this returns.
create function public.store_facade_email_copy(
  copy_sha256 text,
  copy_recipient text,
  copy_size integer,
  copy_raw bytea,
  copy_path text
)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  kept uuid;
begin
  insert into public.facade_email_copies (envelope_recipient, client_id, sha256, size_bytes, raw, storage_path)
    values (copy_recipient, public.facade_email_client(copy_recipient), copy_sha256, copy_size,
      copy_raw, copy_path)
    on conflict (sha256, lower(envelope_recipient)) do nothing
    returning id into kept;
  update public.facade_email_intake set last_accepted_at = now() where id;
  perform public.check_facade_email_health();
  return case when kept is null then 'repeat' else 'stored' end;
end;
$$;
revoke all on function public.store_facade_email_copy(text, text, integer, bytea, text)
  from public, anon, authenticated;
grant execute on function public.store_facade_email_copy(text, text, integer, bytea, text) to service_role;

create function public.record_facade_email_refusal(reason text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  update public.facade_email_intake set last_refused_at = now(), last_refused_reason = reason where id;
  perform public.check_facade_email_health();
end;
$$;
revoke all on function public.record_facade_email_refusal(text) from public, anon, authenticated;
grant execute on function public.record_facade_email_refusal(text) to service_role;

-- The row from the start, so Health shows it before the first copy.
select public.check_facade_email_health();

-- The bucket for large copies, private: a signed-in user reads one through a short-lived signed
-- address, and only the function (service role) writes. Where there is no storage schema (the
-- migration check's throwaway Postgres), there is no bucket.
do $storage$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'No storage schema here, so there is no Facade email copies bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public)
    values ('facade-email-copies', 'facade-email-copies', false)
    on conflict (id) do nothing;
  execute 'drop policy if exists "Signed-in users read Facade email copies" on storage.objects';
  execute $policy$
    create policy "Signed-in users read Facade email copies" on storage.objects
      for select to authenticated using (bucket_id = 'facade-email-copies')
  $policy$;
end;
$storage$;
