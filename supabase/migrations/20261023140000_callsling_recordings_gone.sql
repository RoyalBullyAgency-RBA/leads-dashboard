-- Recordings CallSling no longer has (#99, spec #95). 17 recordings had answered HTTP 404 on every
-- try since the history was loaded and were retried forever (2026-10-23). The queue now notes when
-- a recording was first answered 404, and when it was marked gone: the download step
-- (supabase/functions/_shared/callsling-recordings.ts) marks one gone on a 404 once it has failed
-- 3 tries and its first 404 was at least a day before, and a gone recording is never handed out
-- again. The call stays; only the copy is given up.
--
-- Health's recordings row is worked out here, from the queue, and recorded by the download step
-- after each run and by "Check now".

alter table public.callsling_recordings
  -- When CallSling first answered 404 for it; cleared by any other failure, or a kept copy.
  add column first_404_at timestamptz,
  -- Set once CallSling no longer has it; never tried again.
  add column gone_at timestamptz;

-- The recordings that already meet the rule: failed 3 tries or more with a 404, queued (their first
-- try) at least a day ago. Their first 404 is taken as their queue time.
update public.callsling_recordings
  set first_404_at = queued_at, gone_at = now()
  where stored_at is null
    and gone_at is null
    and attempts >= 3
    and last_error ~ 'answered HTTP 404\.$'
    and queued_at <= now() - interval '24 hours';

-- As before (*_callsling_recordings.sql), without the gone ones, and with each recording's tries
-- and first 404, which the download step needs for the rule. The return type changes, so the
-- function is replaced whole.
drop function public.claim_callsling_recording(integer);
create function public.claim_callsling_recording(lease_seconds integer)
returns table (call_id text, recording_url text, attempts integer, first_404_at timestamptz)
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
          and q.gone_at is null
          and (q.claimed_until is null or q.claimed_until < now())
          and (q.last_tried_at is null
               or q.last_tried_at < now() - make_interval(hours => least(q.attempts, 24)))
        order by q.last_tried_at is not null, length(q.call_id) desc, q.call_id desc
        limit 1
        for update skip locked
    )
    returning r.call_id, r.recording_url, r.attempts, r.first_404_at;
$$;
revoke all on function public.claim_callsling_recording(integer) from public, anon, authenticated;
grant execute on function public.claim_callsling_recording(integer) to service_role;

-- Every try the download step makes, as it ends: whether it kept the copy, and whether its failure
-- counts towards Health's recordings row. A 404 in its day of grace, and the one that marks a
-- recording gone, don't count (Sol's reviews of #106: the last 3 tries can't be read from each
-- recording's latest state, nor kept as one running count, once recordings are retried and
-- become gone). Kept forever; a few rows a day. No browser reads it.
create table public.callsling_recording_tries (
  id bigint generated always as identity primary key,
  call_id text not null,
  ended_at timestamptz not null default now(),
  kept boolean not null,
  counts boolean not null,
  error text
);
alter table public.callsling_recording_tries enable row level security;
create index callsling_recording_tries_newest on public.callsling_recording_tries (id desc);
create index callsling_recording_tries_by_call on public.callsling_recording_tries (call_id, id desc);
revoke all on public.callsling_recording_tries from public, anon, authenticated;

-- Logs each try as it ends, when the download step lets go of the recording. A trigger, so the
-- download step needs no change to keep it, and so a failure here never refuses the step's update.
create function public.log_callsling_recording_try()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.callsling_recording_tries (call_id, kept, counts, error)
    values (
      new.call_id,
      new.stored_at is not null,
      new.stored_at is null and new.last_error is not null and new.gone_at is null
        and (new.first_404_at is null or new.first_404_at <= now() - interval '24 hours'),
      case when new.stored_at is null then new.last_error end
    );
  return null;
exception when others then
  raise warning 'Could not log the try of recording %: %', new.call_id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.log_callsling_recording_try() from public, anon, authenticated;
create trigger log_callsling_recording_try
  after update on public.callsling_recordings
  for each row
  when (old.claimed_until is not null and new.claimed_until is null)
  execute function public.log_callsling_recording_try();

-- Health's recordings row (#99): failed when a recording that isn't gone has failed its last 3
-- tries, or when the step's last 3 tries of recordings that aren't gone all failed (both from the
-- log above, without the tries that don't count), so a broken download shows within
-- about 15 minutes; amber when the only failures are 404s still in their day of grace; otherwise
-- OK. A 404 counts as a failure once its day is over, even before the next try marks it gone.
-- The message counts what is kept, waiting, and gone at CallSling.
create function public.record_callsling_recordings_health()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  kept bigint;
  waiting bigint;
  gone bigint;
  in_grace bigint;
  failing_recordings bigint;
  failing_error text;
  last_tries integer;
  failed_tries integer;
  latest_error text;
  counts text;
  status text;
  message text;
begin
  select count(*) filter (where stored_at is not null),
         count(*) filter (where stored_at is null and gone_at is null),
         count(*) filter (where gone_at is not null),
         count(*) filter (where stored_at is null and gone_at is null
                            and first_404_at > now() - interval '24 hours')
    into kept, waiting, gone, in_grace
    from public.callsling_recordings;

  -- A recording not yet kept has kept none of its tries, so 3 counting ones are its last 3.
  select count(*), (array_agg(last_error order by last_tried_at desc))[1]
    into failing_recordings, failing_error
    from public.callsling_recordings r
    where r.stored_at is null and r.gone_at is null
      and (select count(*) from public.callsling_recording_tries t
             where t.call_id = r.call_id and t.counts) >= 3;

  -- The step's last 3 tries that count either way, of recordings that aren't gone.
  select count(*), count(*) filter (where not last.kept), (array_agg(last.error order by last.id desc))[1]
    into last_tries, failed_tries, latest_error
    from (
      select t.id, t.kept, t.error from public.callsling_recording_tries t
        join public.callsling_recordings r on r.call_id = t.call_id
        where (t.kept or t.counts) and r.gone_at is null
        order by t.id desc
        limit 3
    ) last;

  counts := format('%s kept, %s waiting, %s gone at CallSling.', kept, waiting, gone);
  if last_tries = 3 and failed_tries = 3 then
    status := 'failed';
    message := format('The last 3 tries failed: %s %s', latest_error, counts);
  elsif failing_recordings > 0 then
    status := 'failed';
    message := format('%s %s failed %s last 3 tries: %s %s', failing_recordings,
      case when failing_recordings = 1 then 'has' else 'have' end,
      case when failing_recordings = 1 then 'its' else 'their' end, failing_error, counts);
  elsif in_grace > 0 then
    status := 'warn';
    message := format('%s answered 404 and %s tried again for a day before being marked gone. %s',
      in_grace, case when in_grace = 1 then 'is' else 'are' end, counts);
  else
    status := 'ok';
    message := counts;
  end if;

  perform public.record_health(jsonb_build_array(jsonb_build_object(
    'system', 'callsling', 'key', 'recordings', 'status', status, 'message', message)));
end;
$$;
revoke all on function public.record_callsling_recordings_health() from public, anon, authenticated;
grant execute on function public.record_callsling_recordings_health() to service_role;
