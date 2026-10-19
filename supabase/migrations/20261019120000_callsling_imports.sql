-- The temporary CallSling Call Reports import (#40, #42). CallSling doesn't deliver inbound calls
-- to the webhook and refuses our servers at its API (#24), so its calls come in as the CSV export
-- of its Call Reports, uploaded on the CallSling page. Every upload is kept: who, when, the file as
-- uploaded, the summary it answered with, and each readable row with every column as given. Rows
-- identical to an earlier import's are stored too: duplicates are resolved when reading, by call
-- ID, so removing one import never takes away a call another import also holds.
--
-- Signed-in users read both tables. Nobody writes from the browser: the callsling-import edge
-- function records an upload with the service role, through record_callsling_import below, so an
-- import and its rows are stored together or not at all. Removal (#44) is a soft remove that keeps
-- the record. The anon role gets nothing.

create table public.callsling_imports (
  id uuid primary key default gen_random_uuid(),
  uploaded_at timestamptz not null default now(),
  uploaded_by uuid not null,
  uploaded_by_email text,
  file_name text not null,
  -- The file's text exactly as uploaded.
  file_text text not null,
  -- What the upload answered: rows read, per company added / updated / already here / unreadable,
  -- and each unreadable row's line and reason.
  summary jsonb not null,
  -- Null while the import is live.
  removed_at timestamptz,
  removed_by uuid,
  removed_by_email text
);
alter table public.callsling_imports enable row level security;
create policy "Signed-in users read CallSling imports" on public.callsling_imports
  for select to authenticated using (true);
create index callsling_imports_uploaded_at on public.callsling_imports (uploaded_at desc);

create table public.callsling_import_rows (
  import_id uuid not null references public.callsling_imports (id),
  -- The file's line the row starts on; the header is line 1.
  line integer not null,
  -- CallSling's call ID, from the row's recording link; the same ID the webhook and the API use.
  call_id text not null,
  -- Date & Time, given in US Eastern without seconds, as an instant.
  called_at timestamptz not null,
  -- Every column of the row, exactly as given, keyed by the header's names.
  "row" jsonb not null,
  primary key (import_id, line)
);
alter table public.callsling_import_rows enable row level security;
create policy "Signed-in users read CallSling import rows" on public.callsling_import_rows
  for select to authenticated using (true);
create index callsling_import_rows_call_id on public.callsling_import_rows (call_id);

revoke all on public.callsling_imports, public.callsling_import_rows
  from public, anon, authenticated;
grant select on public.callsling_imports, public.callsling_import_rows to authenticated;

-- One upload and its rows, in one transaction. rows is a JSON array of
-- { line, call_id, called_at, row }. For the import function only.
create function public.record_callsling_import(
  uploaded_by uuid,
  uploaded_by_email text,
  file_name text,
  file_text text,
  summary jsonb,
  rows jsonb
)
returns uuid
language plpgsql volatile set search_path = ''
as $$
declare
  new_id uuid;
begin
  insert into public.callsling_imports
    (uploaded_by, uploaded_by_email, file_name, file_text, summary)
    values (uploaded_by, uploaded_by_email, file_name, file_text, summary)
    returning id into new_id;
  insert into public.callsling_import_rows (import_id, line, call_id, called_at, "row")
    select new_id, r.line, r.call_id, r.called_at, r."row"
    from jsonb_to_recordset(coalesce(rows, '[]'::jsonb))
      as r (line integer, call_id text, called_at timestamptz, "row" jsonb);
  return new_id;
end;
$$;
revoke all on function public.record_callsling_import(uuid, text, text, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_callsling_import(uuid, text, text, text, jsonb, jsonb)
  to service_role;
