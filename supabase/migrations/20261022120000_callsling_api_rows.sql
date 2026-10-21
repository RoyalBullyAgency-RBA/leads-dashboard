-- Every row the app reads from CallSling's API, kept as received, the way webhook deliveries are
-- (#68, spec #64). One table for every kind: a call, a text, a tracking number, a company, and a
-- campaign, which holds the time zone a call's `call_date` is written in (#65). The browser works
-- out Messages from these and the deliveries together (src/lib/messages.ts).
--
-- A row is stored with CallSling's own ID, the feed that read it (the history copy of 2026-10-20,
-- or the 15-minute sync of #69) and when it was read. A new version is stored only when its content
-- differs from the version of the same row read just before it, so loading the same pages twice
-- stores nothing the second time. Nothing is ever changed or removed, even when CallSling drops a
-- row: a trigger refuses it, whoever asks.
--
-- Rows are written only through store_callsling_api_rows, by the edge functions with the service
-- role. Anyone signed in reads them. The anon role gets nothing.

create table public.callsling_api_rows (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('call', 'text', 'tracking_number', 'company', 'campaign')),
  -- CallSling's ID for the row (call_id, text_id, ...), as text. Empty when the row carries none:
  -- such a row is still kept.
  callsling_id text,
  feed text not null check (feed in ('history', 'sync')),
  -- When the page holding the row was read from CallSling.
  read_at timestamptz not null,
  -- The clock, not the transaction's start, so rows stored in one call keep their order.
  stored_at timestamptz not null default clock_timestamp(),
  -- The row's JSON as CallSling sent it, keys in its order; `payload` is the same, parsed, except
  -- that a NUL character, which jsonb can't hold, becomes U+FFFD there (`body` keeps it, escaped).
  body text not null,
  payload jsonb
);
alter table public.callsling_api_rows enable row level security;
create policy "Signed-in users read CallSling API rows" on public.callsling_api_rows
  for select to authenticated using (true);
create index callsling_api_rows_versions
  on public.callsling_api_rows (kind, callsling_id, read_at desc, stored_at desc);

revoke all on public.callsling_api_rows from public, anon, authenticated;
grant select on public.callsling_api_rows to authenticated;

-- Kept as received: nothing is changed or removed.
create function public.refuse_callsling_api_row_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'CallSling API rows are kept as received: % is refused', tg_op;
end;
$$;
revoke all on function public.refuse_callsling_api_row_change() from public, anon, authenticated;
create trigger refuse_callsling_api_row_change
  before update or delete on public.callsling_api_rows
  for each row execute function public.refuse_callsling_api_row_change();
create trigger refuse_callsling_api_rows_truncate
  before truncate on public.callsling_api_rows
  for each statement execute function public.refuse_callsling_api_row_change();

-- Stores each row of `rows` (a JSON array of {kind, callsling_id, feed, read_at, body, payload})
-- unless a version of the same kind and ID read at the same moment, or the one read just before
-- it, has the same payload. Rows are taken in order, so a row repeated within one call is stored once. Writers
-- take turns, so two loads at once can't both store the same version. Returns how many were stored.
create function public.store_callsling_api_rows(rows jsonb)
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
        and v.payload is not distinct from r.payload
    )
    -- ...or the version read just before it says the same.
    and not exists (
      select 1 from (
        select v.payload from public.callsling_api_rows v
        where v.kind = r.kind
          and v.callsling_id is not distinct from nullif(r.callsling_id, '')
          and v.read_at <= r.read_at
        order by v.read_at desc, v.stored_at desc
        limit 1
      ) before_it
      where before_it.payload is not distinct from r.payload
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
