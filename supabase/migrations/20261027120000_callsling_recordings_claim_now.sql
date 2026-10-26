-- Health's "Check now" tries one waiting recording (#100, spec #95), so a fix is confirmed straight
-- away. The download step waits an hour or more after a failed try (up to a day), and "Check now"
-- found nothing waiting while every recording was in that wait (Sol's review 1 of #120). With
-- `now_please`, the claim skips that wait; a recording another run holds, or one gone at CallSling,
-- is still never handed out. Otherwise as before (*_callsling_recordings_gone.sql); the download
-- step passes only `lease_seconds`. A parameter is added, so the function is replaced whole.
drop function public.claim_callsling_recording(integer);
create function public.claim_callsling_recording(lease_seconds integer, now_please boolean default false)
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
          and (now_please
               or q.last_tried_at is null
               or q.last_tried_at < now() - make_interval(hours => least(q.attempts, 24)))
        order by q.last_tried_at is not null, length(q.call_id) desc, q.call_id desc
        limit 1
        for update skip locked
    )
    returning r.call_id, r.recording_url, r.attempts, r.first_404_at;
$$;
revoke all on function public.claim_callsling_recording(integer, boolean) from public, anon, authenticated;
grant execute on function public.claim_callsling_recording(integer, boolean) to service_role;
