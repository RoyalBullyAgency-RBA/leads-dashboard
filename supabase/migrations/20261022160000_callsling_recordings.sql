-- Recordings kept in the app (#71, spec #64). Every call CallSling's API names a recording for
-- waits in a queue; the callsling-recordings function copies each into the private storage bucket
-- `callsling-recordings`, unchanged, under the call's ID, and the Lead plays that copy. Its logic is
-- in supabase/functions/_shared/callsling-recordings.ts; its timer is in
-- *_callsling_recordings_timer.sql.
--
-- Anyone signed in reads the queue (whether a call's copy is kept, or why not yet) and plays the
-- recordings; only the function writes either, with the service role. The anon role gets nothing.

create table public.callsling_recordings (
  -- CallSling's call ID, which the copy is stored under.
  call_id text primary key,
  -- The call's recording link: a CallSling page wrapping the audio (#65).
  recording_url text not null,
  queued_at timestamptz not null default now(),
  -- Set once the copy is kept; a kept copy is never fetched again.
  stored_at timestamptz,
  bytes bigint,
  content_type text,
  attempts integer not null default 0,
  last_tried_at timestamptz,
  -- Why the last try failed, in words the Lead shows; cleared once the copy is kept.
  last_error text,
  -- Held by the run copying it now. A run the platform cuts off lets go when this passes.
  claimed_until timestamptz
);
alter table public.callsling_recordings enable row level security;
create policy "Signed-in users read the CallSling recordings queue" on public.callsling_recordings
  for select to authenticated using (true);
revoke all on public.callsling_recordings from public, anon, authenticated;
grant select on public.callsling_recordings to authenticated;

-- The sync stores each call as CallSling's API reads it (*_callsling_api_rows.sql); a call naming
-- a recording joins the queue then. A link that changes before the copy is kept is followed; a
-- kept copy is left alone. An API row is the record and must never be refused over this, so a
-- failure is only logged.
create function public.queue_callsling_recording()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  seen_url text;
begin
  -- Read inside the block, so the handler below covers it too.
  if jsonb_typeof(new.payload -> 'recording_url') = 'string' then
    seen_url := nullif(btrim(new.payload ->> 'recording_url'), '');
  end if;
  if new.callsling_id is not null and seen_url is not null then
    insert into public.callsling_recordings (call_id, recording_url)
      values (new.callsling_id, seen_url)
      on conflict (call_id) do update
        set recording_url = excluded.recording_url
        where public.callsling_recordings.stored_at is null
          and public.callsling_recordings.recording_url is distinct from excluded.recording_url;
  end if;
  return null;
exception when others then
  raise warning 'Could not queue the recording of API row %: %', new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.queue_callsling_recording() from public, anon, authenticated;
create trigger queue_callsling_recording
  after insert on public.callsling_api_rows
  for each row
  when (new.kind = 'call')
  execute function public.queue_callsling_recording();

-- The calls already held queue too, each with its newest link, so the app copies the history's
-- recordings itself: on 2026-10-21 every one on CallSling's S3 bucket still downloaded (#65).
-- Whatever it can't get comes from the history copy on Stefan's PC (#91).
insert into public.callsling_recordings (call_id, recording_url)
select distinct on (callsling_id) callsling_id, btrim(payload ->> 'recording_url')
  from public.callsling_api_rows
  where kind = 'call'
    and callsling_id is not null
    and jsonb_typeof(payload -> 'recording_url') = 'string'
    and btrim(payload ->> 'recording_url') <> ''
  order by callsling_id, read_at desc, stored_at desc
on conflict (call_id) do nothing;

-- Hands the next recording due to one run, held for lease_seconds. Never-tried ones come first,
-- newest call first, so a new call's recording isn't held up behind the history. One that failed
-- waits an hour per try so far, a day at most, then is tried again.
create function public.claim_callsling_recording(lease_seconds integer)
returns table (call_id text, recording_url text)
language sql volatile security definer
set search_path = ''
as $$
  update public.callsling_recordings r
    set claimed_until = now() + make_interval(secs => lease_seconds),
        attempts = r.attempts + 1,
        last_tried_at = now()
    where r.call_id = (
      select q.call_id from public.callsling_recordings q
        where q.stored_at is null
          and (q.claimed_until is null or q.claimed_until < now())
          and (q.last_tried_at is null
               or q.last_tried_at < now() - make_interval(hours => least(q.attempts, 24)))
        order by q.last_tried_at is not null, length(q.call_id) desc, q.call_id desc
        limit 1
        for update skip locked
    )
    returning r.call_id, r.recording_url;
$$;
revoke all on function public.claim_callsling_recording(integer) from public, anon, authenticated;
grant execute on function public.claim_callsling_recording(integer) to service_role;

-- The bucket, private: a signed-in user plays a copy through a short-lived signed address, and
-- only the function (service role) writes. Where there is no storage schema (the migration
-- check's throwaway Postgres), there is no bucket.
do $storage$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'No storage schema here, so there is no recordings bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public)
    values ('callsling-recordings', 'callsling-recordings', false)
    on conflict (id) do nothing;
  execute 'drop policy if exists "Signed-in users play CallSling recordings" on storage.objects';
  execute $policy$
    create policy "Signed-in users play CallSling recordings" on storage.objects
      for select to authenticated using (bucket_id = 'callsling-recordings')
  $policy$;
end;
$storage$;
