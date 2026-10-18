-- CallSling tracking numbers and their Source labels (#27, #32). A Client's Messages are filtered
-- by Source, the label CallSling gives each tracking number (Google Organic, AI Agent - FB, ...).
-- CallSling's API is closed to us (#24), so the labels are typed in on the CallSling page.
--
-- A row is added when a number's first label is saved, not as deliveries arrive (Claude's call,
-- 2026-10-18). The CallSling page lists every number from the deliveries themselves, as it lists
-- a company the companies table doesn't have yet (#30), so a number shows there before it has a
-- row, and nothing is written on the webhook's path. phone_number is the number as its newest
-- call named it when the label was saved, for reading the table on its own.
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
