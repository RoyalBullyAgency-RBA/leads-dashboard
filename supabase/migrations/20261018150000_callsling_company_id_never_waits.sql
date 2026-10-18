-- The company-ID trigger (#30) never makes a delivery wait or fail (review of #27, 2026-10-18).
-- Its handler catches errors but not a cancel: its update could wait on a company row that is
-- being linked on the CallSling page, and a statement cancelled while waiting rolled the
-- delivery's insert back with it. Now it only updates a row it can lock at once, skipping one
-- that is locked, and gives up on any other lock within lock_timeout, which raises an error the
-- handler does catch. A company ID skipped this way is filled in by the campaign's next delivery.
--
-- A cancel is still not caught, on purpose: it is meant for the whole statement, and since the
-- trigger no longer waits, one would come from the delivery's own insert running out of time.

create or replace function public.record_callsling_company_id()
returns trigger
language plpgsql security definer
set search_path = ''
set lock_timeout = '100ms'
as $$
declare
  seen_campaign_id text;
  seen_company_id text;
begin
  -- Read inside the block, so the handler below covers it too.
  seen_campaign_id := nullif(btrim(new.payload #>> '{call,campaign,campaign_id}'), '');
  seen_company_id := nullif(btrim(new.payload #>> '{call,company,company_id}'), '');
  if seen_campaign_id is not null and seen_company_id is not null then
    update public.callsling_companies c
      set company_id = seen_company_id
      where c.campaign_id in (
          select l.campaign_id
          from public.callsling_companies l
          where l.campaign_id = seen_campaign_id
            and l.company_id is null
          for update skip locked
        )
        and c.company_id is null;
  end if;
  return null;
-- A delivery is the record and must never be refused over this, so a failure is only logged.
exception when others then
  raise warning 'Could not record the CallSling company ID of delivery %: %', new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.record_callsling_company_id() from public, anon, authenticated;
