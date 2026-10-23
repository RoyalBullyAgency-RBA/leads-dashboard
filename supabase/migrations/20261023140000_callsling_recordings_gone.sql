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

-- Health's recordings row (#99): failed when a recording that isn't gone has failed its last 3
-- tries, or when the last 3 tries the step made all failed, so a broken download shows within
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
  last_tries record;
  failing_tries integer := 0;
  tries integer := 0;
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

  -- Every try of a recording not yet kept has failed, so one tried 3 times has failed its last 3,
  -- unless a try is going now (its count already includes it).
  select count(*), (array_agg(last_error order by last_tried_at desc))[1]
    into failing_recordings, failing_error
    from public.callsling_recordings
    where stored_at is null and gone_at is null and last_error is not null and attempts >= 3
      and (claimed_until is null or claimed_until < now())
      and (first_404_at is null or first_404_at <= now() - interval '24 hours');

  for last_tries in
    select stored_at, last_error, first_404_at from public.callsling_recordings
      where gone_at is null and last_tried_at is not null
      order by last_tried_at desc, call_id desc
      limit 3
  loop
    tries := tries + 1;
    if last_tries.stored_at is null and last_tries.last_error is not null
       and (last_tries.first_404_at is null or last_tries.first_404_at <= now() - interval '24 hours') then
      failing_tries := failing_tries + 1;
      latest_error := coalesce(latest_error, last_tries.last_error);
    end if;
  end loop;

  counts := format('%s kept, %s waiting, %s gone at CallSling.', kept, waiting, gone);
  if tries = 3 and failing_tries = 3 then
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
