-- A Client's Jobs, kept in the app (#226, spec #224 stories 6-10): each record a Client's Jobs CRM
-- gave us, kept as received, the way CallSling's API rows are (*_callsling_api_rows.sql). The
-- browser reads them into one shape (src/lib/jobs.ts).
--
-- A Job is keyed by its Client, its Jobs CRM (the Client column's value, such as 'Housecall Pro')
-- and the CRM's own job ID. Each record is stored with where it came from (the CRM's API, or a
-- file), which pull or file that was, and when the CRM was read. A new version is stored only when
-- it says something new against the version read just before it, so a changed status or amount
-- keeps what the Job said before, and loading the same records again stores nothing. Nothing is
-- ever changed or removed: a trigger refuses it, whoever asks.
--
-- Jobs are written only through store_jobs, with the service role. Anyone signed in reads them.
-- The anon role gets nothing.

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  jobs_crm text not null check (btrim(jobs_crm) <> ''),
  crm_job_id text not null check (btrim(crm_job_id) <> ''),
  -- The CRM's API, or a file: an export, or a copy of another tool's records.
  source text not null check (source in ('API', 'file')),
  -- Which pull or file, as people would name it.
  source_name text not null check (btrim(source_name) <> ''),
  -- When the record was read from the Jobs CRM.
  read_at timestamptz not null,
  -- The clock, not the transaction's start, so records stored in one call keep their order.
  stored_at timestamptz not null default clock_timestamp(),
  -- The record's JSON as received; `payload` is the same, parsed, except that a NUL character,
  -- which jsonb can't hold, becomes U+FFFD there (`body` keeps it, escaped).
  body text not null,
  payload jsonb
);
alter table public.jobs enable row level security;
create policy "Signed-in users read Jobs" on public.jobs
  for select to authenticated using (true);
create index jobs_versions
  on public.jobs (client_id, jobs_crm, crm_job_id, read_at desc, stored_at desc);

revoke all on public.jobs from public, anon, authenticated;
grant select on public.jobs to authenticated;

-- Kept as received: nothing is changed or removed.
create function public.refuse_job_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Jobs are kept as received: % is refused', tg_op;
end;
$$;
revoke all on function public.refuse_job_change() from public, anon, authenticated;
create trigger refuse_job_change
  before update or delete on public.jobs
  for each row execute function public.refuse_job_change();
create trigger refuse_jobs_truncate
  before truncate on public.jobs
  for each statement execute function public.refuse_job_change();

-- Stores each record of `rows` (a JSON array of {client_id, jobs_crm, crm_job_id, source,
-- source_name, read_at, body, payload}) unless the same read of the same Job already stored that
-- body, or the version read just before it has the same body. Records are taken in order, so one
-- repeated within a call is stored once, and a load may be sent in chunks. Writers take turns, so
-- two loads at once can't both store the same version. Returns how many were stored, as
-- store_callsling_api_rows does (*_callsling_api_rows_lossless.sql).
create function public.store_jobs(rows jsonb)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r record;
  stored integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('public.jobs'));
  for r in
    select * from jsonb_to_recordset(rows) as x(
      client_id uuid, jobs_crm text, crm_job_id text, source text, source_name text,
      read_at timestamptz, body text, payload jsonb
    )
  loop
    if not exists (
      select 1 from public.jobs v
      where v.client_id = r.client_id and v.jobs_crm = r.jobs_crm and v.crm_job_id = r.crm_job_id
        and v.read_at = r.read_at
        and v.body = r.body
    )
    and not exists (
      select 1 from (
        select v.body from public.jobs v
        where v.client_id = r.client_id and v.jobs_crm = r.jobs_crm
          and v.crm_job_id = r.crm_job_id
          and v.read_at <= r.read_at
        order by v.read_at desc, v.stored_at desc
        limit 1
      ) before_it
      where before_it.body = r.body
    ) then
      insert into public.jobs
        (client_id, jobs_crm, crm_job_id, source, source_name, read_at, body, payload)
        values (r.client_id, r.jobs_crm, r.crm_job_id, r.source, r.source_name, r.read_at,
          r.body, r.payload);
      stored := stored + 1;
    end if;
  end loop;
  return stored;
end;
$$;
revoke all on function public.store_jobs(jsonb) from public, anon, authenticated;
grant execute on function public.store_jobs(jsonb) to service_role;
