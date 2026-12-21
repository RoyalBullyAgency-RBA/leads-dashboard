-- Isolated install of the source contracts used by activity. On an existing
-- installation leave main's tables, triggers, policies and writer intact.
do $install$
declare t text;
begin
  if to_regclass('public.callsling_api_rows') is not null then return; end if;
  create table public.clients (
    id uuid primary key default gen_random_uuid(), name text not null,
    facade_email text, flag text, created_at timestamptz not null default now()
  );
  create table public.callsling_companies (
    company_id text primary key, company_name text not null,
    campaign_id text, campaign_name text, client_id uuid references public.clients(id),
    created_at timestamptz not null default now()
  );
  create table public.callsling_numbers (
    tracking_number_id text primary key, phone_number text not null, source text,
    company_id text, created_at timestamptz not null default now()
  );
  create table public.callsling_deliveries (
    id uuid primary key default gen_random_uuid(), received_at timestamptz not null default now(),
    content_type text, headers jsonb not null, body text not null, body_base64 text, payload jsonb
  );
  create table public.callsling_recordings (
    call_id text primary key, recording_url text not null, queued_at timestamptz not null default now(),
    stored_at timestamptz, bytes bigint, content_type text, attempts integer not null default 0,
    last_tried_at timestamptz, last_error text, claimed_until timestamptz, gone_at timestamptz
  );
  create table public.callsling_api_rows (
    id uuid primary key default gen_random_uuid(),
    kind text not null check (kind in ('call','text','tracking_number','company','campaign')),
    callsling_id text, feed text not null check (feed in ('history','sync')),
    read_at timestamptz not null, stored_at timestamptz not null default clock_timestamp(),
    body text not null, payload jsonb
  );
  create index callsling_api_rows_versions on public.callsling_api_rows
    (kind, callsling_id, read_at desc, stored_at desc);
  foreach t in array array['clients','callsling_companies','callsling_numbers',
    'callsling_deliveries','callsling_api_rows','callsling_recordings'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy legacy_read on public.%I for select to authenticated using ((select public.is_staff()))',t);
  end loop;
  -- Main c2bb7cc, 20261105140700_callsling_api_rows_lossless.sql
create or replace function public.store_callsling_api_rows(rows jsonb)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r record;
  stored integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('public.callsling_api_rows'));
  for r in
    select * from jsonb_to_recordset(rows) as x(
      kind text, callsling_id text, feed text, read_at timestamptz, body text, payload jsonb
    )
  loop
    -- The same read already stored it (a row repeated in one read, or the pages loaded again)...
    if not exists (
      select 1 from public.callsling_api_rows v
      where v.kind = r.kind
        and v.callsling_id is not distinct from nullif(r.callsling_id, '')
        and v.read_at = r.read_at
        and v.body = r.body
    )
    -- ...or the version read just before it has the same body.
    and not exists (
      select 1 from (
        select v.body from public.callsling_api_rows v
        where v.kind = r.kind
          and v.callsling_id is not distinct from nullif(r.callsling_id, '')
          and v.read_at <= r.read_at
        order by v.read_at desc, v.stored_at desc
        limit 1
      ) before_it
      where before_it.body = r.body
    ) then
      insert into public.callsling_api_rows (kind, callsling_id, feed, read_at, body, payload)
        values (r.kind, nullif(r.callsling_id, ''), r.feed, r.read_at, r.body, r.payload);
      stored := stored + 1;
    end if;
  end loop;
  return stored;
end;
$$;
revoke all on function public.store_callsling_api_rows(jsonb) from public, anon, authenticated;
grant execute on function public.store_callsling_api_rows(jsonb) to service_role;
end $install$;
