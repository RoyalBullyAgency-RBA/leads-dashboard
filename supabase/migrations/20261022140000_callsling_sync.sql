-- The 15-minute CallSling sync (#69, spec #64). Every 15 minutes the callsling-sync function reads
-- the recent calls and texts through the relay and stores them through store_callsling_api_rows
-- (*_callsling_api_rows.sql). Its logic is in supabase/functions/_shared/callsling-sync.ts; the
-- timer is in *_callsling_sync_timer.sql.
--
-- One row keeps what a run leaves for the next (the daily read's progress, so a run cut short
-- resumes it where it stopped; the last request, so the pace holds across runs; CallSling's
-- rate-limit pause) and the last run's result, which the CallSling page shows. Anyone signed in
-- reads it; only the function writes it, with the service role. The anon role gets nothing.

create table public.callsling_sync (
  id boolean primary key default true check (id),
  -- The daily read, if a run stopped part way through it, and its page next due (SyncState.daily).
  daily_cycle jsonb,
  -- When the last finished daily read (the last 30 days, tracking numbers, companies, campaigns)
  -- was planned.
  daily_read_at timestamptz,
  last_request_at timestamptz,
  -- After a rate-limit answer, when the sync may ask CallSling again.
  paused_until timestamptz,
  -- Held by the run going now. A run the platform cuts off lets go when this passes.
  running_until timestamptz,
  last_run_started_at timestamptz,
  last_run_ended_at timestamptz,
  last_run_outcome text
    check (last_run_outcome in ('done', 'out-of-time', 'waiting', 'rate-limited', 'failed')),
  -- CallSling's or our server's own message, with the key and the relay secret masked.
  last_run_message text,
  last_run_requests integer,
  last_run_rows integer,
  last_run_stored integer
);
alter table public.callsling_sync enable row level security;
create policy "Signed-in users read the CallSling sync" on public.callsling_sync
  for select to authenticated using (true);
revoke all on public.callsling_sync from public, anon, authenticated;
grant select on public.callsling_sync to authenticated;
insert into public.callsling_sync default values;

-- Holds the state for one run at a time, so a slow run and the next tick never ask CallSling at
-- once. Returns the state, or nothing while another run holds it.
create function public.claim_callsling_sync(lease_seconds integer)
returns setof public.callsling_sync
language sql volatile security definer
set search_path = ''
as $$
  update public.callsling_sync
    set running_until = now() + make_interval(secs => lease_seconds)
    where id and (running_until is null or running_until < now())
    returning *;
$$;
revoke all on function public.claim_callsling_sync(integer) from public, anon, authenticated;
grant execute on function public.claim_callsling_sync(integer) to service_role;

-- The sync function's address is public: the gateway's JWT check is off for it, as the timer has no
-- user to sign in as. Its credential is a ticket the timer has the database issue with each call,
-- good once and for 10 minutes. Nobody but the timer (the database's own role) can issue one, and
-- no browser can read them, so no secret has to be set by hand.
create table public.callsling_sync_tickets (
  ticket text primary key,
  issued_at timestamptz not null default now()
);
alter table public.callsling_sync_tickets enable row level security;
revoke all on public.callsling_sync_tickets from public, anon, authenticated;

create function public.issue_callsling_sync_ticket()
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  issued text := gen_random_uuid()::text;
begin
  delete from public.callsling_sync_tickets where issued_at < now() - interval '1 hour';
  insert into public.callsling_sync_tickets (ticket) values (issued);
  return issued;
end;
$$;
revoke all on function public.issue_callsling_sync_ticket() from public, anon, authenticated;

create function public.redeem_callsling_sync_ticket(ticket text)
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  delete from public.callsling_sync_tickets t
    where t.ticket = redeem_callsling_sync_ticket.ticket
      and t.issued_at > now() - interval '10 minutes';
  return found;
end;
$$;
revoke all on function public.redeem_callsling_sync_ticket(text) from public, anon, authenticated;
grant execute on function public.redeem_callsling_sync_ticket(text) to service_role;

-- The daily read refreshes tracking numbers and companies (spec #64, stories 30 and 34): one
-- CallSling lists that the app lacks is added as it is stored, a company as Not assigned. A number
-- without a company is given the one CallSling names. Nothing already recorded is overwritten,
-- least of all the Client a company is linked to on the CallSling page. An API row is the record
-- and must never be refused over this, so a failure is only logged.
create function public.record_callsling_api_number_or_company()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  seen_company_id text;
  seen_company_name text;
  seen_number_id text;
  seen_phone_number text;
begin
  -- Read inside the block, so the handler below covers it too. Company 0 is CallSling's "none".
  seen_company_id := nullif(nullif(btrim(new.payload ->> 'company_id'), ''), '0');
  if new.kind = 'company' then
    seen_company_name := nullif(btrim(new.payload ->> 'company_name'), '');
    if seen_company_id is not null and seen_company_name is not null then
      insert into public.callsling_companies (company_id, company_name)
        values (seen_company_id, seen_company_name)
        on conflict (company_id) do nothing;
    end if;
  elsif new.kind = 'tracking_number' then
    seen_number_id := nullif(btrim(new.payload ->> 'tracking_number_id'), '');
    seen_phone_number := nullif(btrim(new.payload ->> 'tracking_phone_number'), '');
    if seen_number_id is not null and seen_phone_number is not null then
      insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
        values (seen_number_id, seen_phone_number, seen_company_id)
        on conflict (tracking_number_id) do update
          set company_id = excluded.company_id
          where public.callsling_numbers.company_id is null and excluded.company_id is not null;
    end if;
  end if;
  return null;
exception when others then
  raise warning 'Could not record the CallSling % of API row %: %', new.kind, new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.record_callsling_api_number_or_company() from public, anon, authenticated;
create trigger record_callsling_api_number_or_company
  after insert on public.callsling_api_rows
  for each row
  when (new.kind in ('company', 'tracking_number'))
  execute function public.record_callsling_api_number_or_company();
