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

-- How many of the download step's tries in a row have failed, across recordings, and why the last
-- did (Sol's review of #106: the 3 recordings tried last aren't the last 3 tries when one is
-- retried in between). One row; no browser reads it.
create table public.callsling_recordings_tries (
  id boolean primary key default true check (id),
  failed_in_a_row integer not null default 0,
  last_error text
);
alter table public.callsling_recordings_tries enable row level security;
revoke all on public.callsling_recordings_tries from public, anon, authenticated;
insert into public.callsling_recordings_tries default values;

-- Counts each try as it ends, when the download step lets go of the recording: a kept copy ends a
-- run of failures, a failure adds to it, and a 404 in its day of grace (or one that marks the
-- recording gone) does neither. A trigger, so the download step needs no change to keep it, and
-- so a failure here never refuses the step's update.
create function public.count_callsling_recording_try()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.stored_at is not null then
    update public.callsling_recordings_tries set failed_in_a_row = 0, last_error = null where id;
  elsif new.last_error is not null and new.gone_at is null
    and (new.first_404_at is null or new.first_404_at <= now() - interval '24 hours') then
    update public.callsling_recordings_tries
      set failed_in_a_row = failed_in_a_row + 1, last_error = new.last_error
      where id;
  end if;
  return null;
exception when others then
  raise warning 'Could not count the try of recording %: %', new.call_id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.count_callsling_recording_try() from public, anon, authenticated;
create trigger count_callsling_recording_try
  after update on public.callsling_recordings
  for each row
  when (old.claimed_until is not null and new.claimed_until is null)
  execute function public.count_callsling_recording_try();

-- Health's recordings row (#99): failed when a recording that isn't gone has failed its last 3
-- tries, or when the step's last 3 tries all failed, so a broken download shows within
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
  failed_in_a_row integer;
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

  select t.failed_in_a_row, t.last_error into failed_in_a_row, latest_error
    from public.callsling_recordings_tries t where t.id;

  counts := format('%s kept, %s waiting, %s gone at CallSling.', kept, waiting, gone);
  if failed_in_a_row >= 3 then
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
