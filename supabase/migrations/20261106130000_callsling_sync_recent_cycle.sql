-- Where a run stopped in today's and yesterday's reads, and the daily read's turn (#156). A run
-- that stops part way through today's and yesterday's reads leaves its place here, as it does for
-- the daily read, and the next run resumes there instead of at the first page. When a run's time
-- ran out before the daily read had a page, the next run starts with the daily read. Like the rest
-- of the row, only the callsling-sync function writes them (supabase/functions/_shared/callsling-sync.ts),
-- and claim_callsling_sync() returns them with the row.
alter table public.callsling_sync
  add column recent_cycle jsonb,
  add column daily_first boolean not null default false;
