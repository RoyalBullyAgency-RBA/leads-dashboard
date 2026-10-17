-- CallSling connection (#14, Stefan 2026-10-17: "starting from the webhook and the API key").
-- The keys Stefan enters in the app live in one row that no browser can read. The browser sets
-- them and reads their status through the functions below, which never return a key; the edge
-- functions read them with the service role.

create table public.callsling_connection (
  id boolean primary key default true check (id),
  signature_key text,
  signature_key_set_at timestamptz,
  api_key text,
  api_key_set_at timestamptz,
  api_checked_at timestamptz,
  api_check_status integer,
  api_check_message text,
  last_refused_at timestamptz,
  last_refused_reason text
);
alter table public.callsling_connection enable row level security;
insert into public.callsling_connection default values;

-- Every signed delivery, kept exactly as received. Turning these into Messages waits on the
-- first real sample (#14, checkpoint 4).
create table public.callsling_deliveries (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  content_type text,
  headers jsonb not null,
  body text not null,
  -- The raw bytes, only when the body isn't valid UTF-8 and so `body` can't hold them exactly.
  body_base64 text,
  payload jsonb
);
alter table public.callsling_deliveries enable row level security;
create policy "Signed-in users read deliveries" on public.callsling_deliveries
  for select to authenticated using (true);
create index callsling_deliveries_received_at on public.callsling_deliveries (received_at desc);

create function public.callsling_connection_status()
returns table (
  signature_key_set_at timestamptz,
  api_key_set_at timestamptz,
  api_checked_at timestamptz,
  api_check_status integer,
  api_check_message text,
  last_refused_at timestamptz,
  last_refused_reason text
)
language sql stable security definer set search_path = ''
as $$
  select
    case when c.signature_key is null then null else c.signature_key_set_at end,
    case when c.api_key is null then null else c.api_key_set_at end,
    c.api_checked_at, c.api_check_status, c.api_check_message,
    c.last_refused_at, c.last_refused_reason
  from public.callsling_connection c
  where auth.uid() is not null;
$$;

-- kind is 'signature' or 'api'. An empty value clears the key.
create function public.set_callsling_key(kind text, value text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  cleaned text := nullif(btrim(value), '');
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if kind = 'signature' then
    update public.callsling_connection
      set signature_key = cleaned, signature_key_set_at = now()
      where id; -- Supabase refuses an UPDATE without a WHERE clause
  elsif kind = 'api' then
    update public.callsling_connection
      set api_key = cleaned, api_key_set_at = now(),
          api_checked_at = null, api_check_status = null, api_check_message = null
      where id;
  else
    raise exception 'Unknown key kind: %', kind;
  end if;
end;
$$;

revoke all on function public.callsling_connection_status() from public, anon;
revoke all on function public.set_callsling_key(text, text) from public, anon;
grant execute on function public.callsling_connection_status() to authenticated;
grant execute on function public.set_callsling_key(text, text) to authenticated;
