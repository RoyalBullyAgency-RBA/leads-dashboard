-- A call's transcripts kept in the app (#233, spec #232 stories 1-2), shown in its Lead's "From the
-- calls" slot. Each is keyed by CallSling's call ID and its source, so one call keeps a transcript
-- from each source side by side: Michael's file (`Callsling Jobs August 2025.xlsx`, loaded once by
-- hand) and later the local transcription model (#235).
--
-- Anyone signed in reads them; no browser role writes them. They are loaded through
-- store_call_transcripts below, which only the service role may run.

create table public.call_transcripts (
  -- CallSling's call ID, as the API rows and the recordings queue name it.
  call_id text not null check (btrim(call_id) <> ''),
  -- What made it: a file's name, or a model's name.
  source text not null check (btrim(source) <> ''),
  source_kind text not null check (source_kind in ('file', 'model')),
  -- A model's revision; null for a file.
  source_version text check (btrim(source_version) <> ''),
  text text not null check (btrim(text) <> ''),
  -- When the source made it, where the source says; Michael's file doesn't.
  transcribed_at timestamptz,
  -- When the app first kept it, or last kept a change to it.
  stored_at timestamptz not null default now(),
  primary key (call_id, source)
);
alter table public.call_transcripts enable row level security;
create policy "Signed-in users read the call transcripts" on public.call_transcripts
  for select to authenticated using (true);
revoke all on public.call_transcripts from public, anon, authenticated;
grant select on public.call_transcripts to authenticated;

-- Stores a JSON array of transcripts, each {call_id, source, source_kind, text} with
-- source_version and transcribed_at where known, and answers how many it stored. A transcript the
-- app already has for that call and source, the same in every field, is skipped, so loading the same
-- rows again stores 0 and a load can be sent in chunks. One that differs replaces the kept one
-- (a source run again keeps its newest). A malformed row refuses the whole call, naming it.
create function public.store_call_transcripts(transcripts jsonb)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  item jsonb;
  stored integer := 0;
  changed integer;
  n integer := 0;
begin
  if jsonb_typeof(transcripts) is distinct from 'array' then
    raise exception 'Send the transcripts as a JSON array.' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(transcripts) loop
    n := n + 1;
    if jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item -> 'call_id') is distinct from 'string'
      or jsonb_typeof(item -> 'source') is distinct from 'string'
      or jsonb_typeof(item -> 'source_kind') is distinct from 'string'
      or jsonb_typeof(item -> 'text') is distinct from 'string'
      or (item ? 'source_version' and jsonb_typeof(item -> 'source_version') not in ('string', 'null'))
      or (item ? 'transcribed_at' and jsonb_typeof(item -> 'transcribed_at') not in ('string', 'null'))
    then
      raise exception 'Transcript % needs call_id, source, source_kind and text as strings.', n
        using errcode = '22023';
    end if;
    insert into public.call_transcripts
        (call_id, source, source_kind, source_version, text, transcribed_at)
      values (
        item ->> 'call_id',
        item ->> 'source',
        item ->> 'source_kind',
        item ->> 'source_version',
        item ->> 'text',
        (item ->> 'transcribed_at')::timestamptz
      )
      on conflict (call_id, source) do update
        set source_kind = excluded.source_kind,
            source_version = excluded.source_version,
            text = excluded.text,
            transcribed_at = excluded.transcribed_at,
            stored_at = now()
        where (public.call_transcripts.source_kind, public.call_transcripts.source_version,
               public.call_transcripts.text, public.call_transcripts.transcribed_at)
          is distinct from
              (excluded.source_kind, excluded.source_version, excluded.text,
               excluded.transcribed_at);
    get diagnostics changed = row_count;
    stored := stored + changed;
  end loop;
  return stored;
end;
$$;
-- The service role keeps its own grant; a load by hand from a signed-in session grants
-- `authenticated` execute for the load and revokes it straight after.
revoke all on function public.store_call_transcripts(jsonb) from public, anon, authenticated;
grant execute on function public.store_call_transcripts(jsonb) to service_role;
