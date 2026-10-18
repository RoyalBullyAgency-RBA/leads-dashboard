-- CallSling tracking numbers and their Source labels (#27, #32). A Client's Messages are filtered
-- by Source, the label CallSling gives each tracking number (Google Organic, AI Agent - FB, ...).
-- CallSling's API is closed to us (#24), so the labels are typed in on the CallSling page.
--
-- The table records each tracking number seen in a delivery, as #32 asks (review of #27,
-- 2026-10-18): a trigger adds a number's row as the webhook stores its first delivery, and the
-- deliveries already stored are read once below. Saving a label on the CallSling page upserts the
-- row, so it also works for a number the browser has seen but the table hasn't. phone_number is
-- the number as its first delivery named it, or its newest call when a label was last saved.
--
-- Anyone signed in reads and writes it (insert and update, no delete), since access rules are
-- deferred (Stefan, 2026-10-17, #12). The anon role gets nothing.

create table public.callsling_numbers (
  tracking_number_id text primary key,
  phone_number text not null,
  -- Empty is "no Source yet": the app shows the phone number instead.
  source text check (source is null or btrim(source) <> ''),
  created_at timestamptz not null default now()
);
alter table public.callsling_numbers enable row level security;
create policy "Signed-in users read CallSling numbers" on public.callsling_numbers
  for select to authenticated using (true);
create policy "Signed-in users add CallSling numbers" on public.callsling_numbers
  for insert to authenticated with check (true);
create policy "Signed-in users change CallSling numbers" on public.callsling_numbers
  for update to authenticated using (true) with check (true);

revoke all on public.callsling_numbers from public, anon, authenticated;
grant select, insert, update on public.callsling_numbers to authenticated;

-- Like the company-ID trigger (*_callsling_company_id_never_waits.sql), this never makes a
-- delivery wait or fail. A number already in the table is left alone without taking a lock. A new
-- one can wait only on another transaction adding or changing that same row, and lock_timeout
-- turns a longer wait into an error the handler catches. A number missed this way gets its row
-- from its next delivery, or when its label is saved.
create function public.record_callsling_number()
returns trigger
language plpgsql security definer
set search_path = ''
set lock_timeout = '100ms'
as $$
declare
  seen_number_id text;
  seen_phone_number text;
begin
  -- Read inside the block, so the handler below covers it too.
  seen_number_id := nullif(btrim(new.payload #>> '{call,tracking_number_id}'), '');
  seen_phone_number := nullif(btrim(new.payload #>> '{call,tracking_phone_number}'), '');
  if seen_number_id is not null and seen_phone_number is not null
    and not exists (
      select 1 from public.callsling_numbers n where n.tracking_number_id = seen_number_id
    ) then
    insert into public.callsling_numbers (tracking_number_id, phone_number)
      values (seen_number_id, seen_phone_number)
      on conflict (tracking_number_id) do nothing;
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

-- Once, from the deliveries already stored: each number, as its newest call named it.
insert into public.callsling_numbers (tracking_number_id, phone_number)
select distinct on (tracking_number_id) tracking_number_id, phone_number
from (
  select
    nullif(btrim(d.payload #>> '{call,tracking_number_id}'), '') as tracking_number_id,
    nullif(btrim(d.payload #>> '{call,tracking_phone_number}'), '') as phone_number,
    d.received_at
  from public.callsling_deliveries d
) seen
where tracking_number_id is not null and phone_number is not null
order by tracking_number_id, received_at desc
on conflict (tracking_number_id) do nothing;
