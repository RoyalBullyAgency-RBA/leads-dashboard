-- Complete the isolated contracts only. Leave main's own schema and trigger intact.
do $install$
begin
  if not exists (select from pg_policies where schemaname='public'
    and tablename='callsling_api_rows' and policyname='legacy_read') then return; end if;
  alter table public.clients
    add column if not exists active boolean not null default true,
    add column if not exists trade text check (btrim(trade) <> ''),
    add column if not exists service_area text check (btrim(service_area) <> ''),
    add column if not exists owner_name text check (btrim(owner_name) <> ''),
    add column if not exists jobs_crm text check (btrim(jobs_crm) <> ''),
    add column if not exists jobs_intake text not null default 'unknown'
      check (jobs_intake in ('API','manual export','unknown')),
    add column if not exists jobs_access text not null default 'none'
      check (jobs_access in ('none','asked','have access'));

  if to_regprocedure('public.record_callsling_api_number_or_company()') is not null then return; end if;
-- Main c2bb7cc, callsling_fill_in and callsling_sync.
create function public.callsling_company_name(company text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(btrim(r.payload ->> 'company_name'), '')
       from public.callsling_api_rows r
       where r.kind = 'company' and r.callsling_id = company
         and nullif(btrim(r.payload ->> 'company_name'), '') is not null
       order by r.read_at desc, r.stored_at desc
       limit 1),
    (select nullif(btrim(d.payload #>> '{call,company,company_name}'), '')
       from public.callsling_deliveries d
       where btrim(d.payload #>> '{call,company,company_id}') = company
         and nullif(btrim(d.payload #>> '{call,company,company_name}'), '') is not null
       order by d.received_at desc
       limit 1),
    'Company ' || company
  );
$$;
revoke all on function public.callsling_company_name(text) from public, anon, authenticated;

-- As *_callsling_sync.sql, with the tracking number's company added, and a company list row
-- replacing a stand-in name.
create or replace function public.record_callsling_api_number_or_company()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  seen_company_id text;
  seen_company_name text;
  seen_number_id text;
  seen_phone_number text;
begin
  -- Read inside the block, so the handler below covers it too. Company 0 is CallSling's "none".
  seen_company_id := nullif(nullif(btrim(new.payload ->> 'company_id'), ''), '0');
  if new.kind = 'company' then
    seen_company_name := nullif(btrim(new.payload ->> 'company_name'), '');
    if seen_company_id is not null and seen_company_name is not null then
      insert into public.callsling_companies (company_id, company_name)
        values (seen_company_id, seen_company_name)
        on conflict (company_id) do update
          set company_name = excluded.company_name
          where public.callsling_companies.company_name
            = 'Company ' || public.callsling_companies.company_id;
    end if;
  elsif new.kind = 'tracking_number' then
    if seen_company_id is not null then
      insert into public.callsling_companies (company_id, company_name)
        values (seen_company_id, public.callsling_company_name(seen_company_id))
        on conflict (company_id) do nothing;
    end if;
    seen_number_id := nullif(btrim(new.payload ->> 'tracking_number_id'), '');
    seen_phone_number := nullif(btrim(new.payload ->> 'tracking_phone_number'), '');
    if seen_number_id is not null and seen_phone_number is not null then
      insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
        values (seen_number_id, seen_phone_number, seen_company_id)
        on conflict (tracking_number_id) do update
          set company_id = excluded.company_id
          where public.callsling_numbers.company_id is null and excluded.company_id is not null;
    end if;
  end if;
  return null;
exception when others then
  raise warning 'Could not record the CallSling % of API row %: %', new.kind, new.id, sqlerrm;
  return null;
end;
$$;

revoke all on function public.record_callsling_api_number_or_company() from public, anon, authenticated;
create trigger record_callsling_api_number_or_company
  after insert on public.callsling_api_rows
  for each row
  when (new.kind in ('company', 'tracking_number'))
  execute function public.record_callsling_api_number_or_company();
end $install$;

create or replace function activity.digits(phone text) returns text immutable strict language sql as $$
  select regexp_replace(regexp_replace(phone,'[^0-9]','','g'),'^1(?=[0-9]{10}$)','')
$$;

-- A single snapshot per page. No backfill or cursor stored alongside ingestion.
create or replace function public.activity_page(page_size integer, before_time timestamptz default null,
  before_id text default null)
returns table(event_id text, occurred_at timestamptz, direction text, message_body text,
  status text, tracking_number_id text, company_id text, client_id uuid, source text,
  recording_key text, shown_feed text, feeds text[], versions bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_staff() is not true or page_size is null or page_size not between 1 and 100
    or (before_time is null) <> (before_id is null) then return; end if;
  return query
  with metadata as (
    select distinct on (a.kind,a.callsling_id) a.kind,a.callsling_id,a.payload
    from public.callsling_api_rows a
    where a.kind in ('tracking_number','campaign') and nullif(a.callsling_id,'') is not null
      and jsonb_typeof(a.payload)='object'
    order by a.kind,a.callsling_id,a.read_at desc,a.stored_at desc,a.id
  ), deliveries as (
    select d.*, case when activity.label(d.payload->'event')='user.text'
      and jsonb_typeof(d.payload->'text')='object' then 'text' else 'call' end as kind
    from public.callsling_deliveries d
  ), hooks as (
    select d.*, d.payload->d.kind as item from deliveries d
  ), candidates as (
    select h.kind, case when h.kind='text' then coalesce(activity.id_of(h.item->'sms_id'),
      activity.id_of(h.item->'text_id')) else activity.id_of(h.item->'call_id') end as provider_id,
      h.id, 'webhook'::text as feed, h.received_at as seen, h.received_at as stored,
      activity.sent(h.payload->'timestamp',h.received_at) as sent, h.item
    from hooks h where h.kind='text' or (
      activity.id_of(h.item#>'{company,company_id}') is not null
      and activity.label(h.item#>'{company,company_name}') is not null
      and activity.id_of(h.item#>'{campaign,campaign_id}') is not null
      and activity.label(h.item#>'{campaign,campaign_name}') is not null)
    union all
    select a.kind,activity.id_of(a.payload->(a.kind||'_id')),a.id,a.feed,
      a.read_at,a.stored_at,null,a.payload
    from public.callsling_api_rows a where a.kind in ('text','call')
  ), ranked as (
    select c.*, row_number() over (partition by c.kind,c.provider_id,(c.feed='webhook')
      order by c.seen desc,c.stored desc,c.id) as priority
    from candidates c where c.provider_id is not null
  ), events as (
    select r.kind,r.provider_id,array_agg(distinct r.feed) as origins,count(*) as total
    from ranked r group by r.kind,r.provider_id
  ), chosen as (
    select e.*,coalesce(a.item,h.item) as item,h.item as hook,h.sent,a.seen,
      coalesce(a.feed,h.feed) as feed,coalesce(activity.id_of(a.item->'tracking_number_id'),
        activity.id_of(h.item->'tracking_number_id')) as number_id
    from events e
    left join ranked a on (a.kind,a.provider_id)=(e.kind,e.provider_id)
      and a.priority=1 and a.feed<>'webhook'
    left join ranked h on (h.kind,h.provider_id)=(e.kind,e.provider_id)
      and h.priority=1 and h.feed='webhook'
  ), resolved as (
    select c.*,c.kind||':'||c.provider_id as key,
      coalesce(c.sent,activity.wall(activity.label(c.item->(c.kind||'_date')),
        activity.label(coalesce(direct.payload,via.payload)->'time_zone'),c.seen)) as moment,
      coalesce(case when c.kind='call' then activity.id_of(c.hook#>'{company,company_id}') end,nullif(n.company_id,''),
        case when c.kind='text' and c.feed<>'webhook' then nullif(activity.id_of(c.item->'company_id'),'0') end) as owner_id,
      activity.label(to_jsonb(n.source)) as label,
      coalesce(activity.label(c.item->'tracking_phone_number'),activity.label(c.hook->'tracking_phone_number')) as phone,
      coalesce(activity.label(c.hook->'direction'),case when c.feed<>'webhook' then
        activity.label(c.item->(case when c.kind='text' then 'text_type' else 'direction' end)) end) as way
    from chosen c
    left join public.callsling_numbers n on n.tracking_number_id=c.number_id
    left join metadata num on num.kind='tracking_number' and num.callsling_id=activity.id_of(c.item->'tracking_number_id')
    left join metadata via on via.kind='campaign' and via.callsling_id=activity.id_of(num.payload->'campaign_id')
    left join metadata direct on direct.kind='campaign' and c.kind='text'
      and direct.callsling_id=nullif(activity.id_of(c.item->'campaign_id'),'0')
  ), -- Main discovers numbers from every call delivery, plus API-only calls.
  calls as (
    select activity.id_of(d.payload#>'{call,tracking_number_id}') as number_id,
      d.payload->'call' as item, activity.sent(d.payload->'timestamp',d.received_at) as moment,
      d.received_at as received,d.id,
      activity.id_of(d.payload#>'{call,company,company_id}') is not null and
        activity.label(d.payload#>'{call,company,company_name}') is not null as assigned
    from public.callsling_deliveries d where jsonb_typeof(d.payload->'call')='object'
    union all
    select r.number_id,r.item,r.moment,null,null,r.owner_id is not null
    from resolved r where r.kind='call' and not exists (
      select 1 from public.callsling_deliveries d
      where activity.id_of(d.payload#>'{call,call_id}')=r.provider_id)
  ), phones as (
    select c.*, activity.label(c.item->'tracking_phone_number') as tracking,
      activity.label(c.item->'caller_phone_number') as caller,
      lower(activity.label(c.item->'direction'))='outbound' as outbound
    from calls c where c.number_id is not null
  ), inbound as (
    select distinct on (p.number_id) p.number_id,p.tracking from phones p
    where p.outbound is not true and p.tracking is not null
    order by p.number_id,p.moment desc,p.received desc nulls last,p.id
  ), identified as (
    select p.*,case when p.outbound and activity.digits(p.caller)=activity.digits(
      coalesce(nullif(n.phone_number,''),activity.label(m.payload->'tracking_phone_number'),i.tracking))
      then p.caller else p.tracking end as ours
    from phones p
    left join public.callsling_numbers n on n.tracking_number_id=p.number_id
    left join metadata m on m.kind='tracking_number' and m.callsling_id=p.number_id
    left join inbound i on i.number_id=p.number_id
    where p.assigned
  ), seen as (
    select distinct on (p.number_id) p.number_id,p.ours from identified p where p.ours is not null
    order by p.number_id,p.moment desc,p.received desc nulls last,p.id
  )
  select r.key,r.moment,r.way,
    case when r.kind='text' and jsonb_typeof(r.item->'text_body')='string' then r.item->>'text_body' end,
    case when r.kind='call' then activity.label(r.item->'call_status') end,
    r.number_id,r.owner_id,co.client_id,
    coalesce(r.label,s.ours,r.phone,'No tracking number'),rec.call_id,r.feed,r.origins,r.total
  from resolved r
  left join seen s on lower(r.way)='outbound' and s.number_id=r.number_id
  left join public.callsling_companies co on co.company_id=r.owner_id
  left join public.callsling_recordings rec on r.kind='call' and rec.call_id=r.provider_id and rec.stored_at is not null
  where before_time is null or (r.moment,r.key)<(before_time,before_id)
  order by r.moment desc,r.key desc limit page_size;
end $$;
revoke all on function public.activity_page(integer,timestamptz,text) from public,anon;
grant execute on function public.activity_page(integer,timestamptz,text) to authenticated;
