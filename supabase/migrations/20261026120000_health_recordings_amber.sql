-- Health's recordings row is amber only when its only failures are 404s still inside their day of
-- grace (spec #95). It was amber whenever one was, even beside another failure short of 3, which is
-- OK (Sol's review 4 of #106, carried to #100). Only the function changes.
create or replace function public.record_callsling_recordings_health()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  kept bigint;
  waiting bigint;
  gone bigint;
  in_grace bigint;
  other_failures bigint;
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
                            and first_404_at > now() - interval '24 hours'),
         -- Waiting recordings whose last try failed some other way, or with a 404 past its day.
         count(*) filter (where stored_at is null and gone_at is null and last_error is not null
                            and (first_404_at is null or first_404_at <= now() - interval '24 hours'))
    into kept, waiting, gone, in_grace, other_failures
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
  elsif in_grace > 0 and other_failures = 0 then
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
