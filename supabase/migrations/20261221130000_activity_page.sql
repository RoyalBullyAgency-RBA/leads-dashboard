-- Keep conversions private. Malformed provider values must not break a page.
create schema if not exists activity;
revoke all on schema activity from public, anon, authenticated;

create or replace function activity.label(v jsonb) returns text immutable language sql as $$
  select case when jsonb_typeof(v)='string' then nullif(btrim(v #>> '{}', E' \t\r\n'),'') end
$$;
create or replace function activity.id_of(v jsonb) returns text immutable language sql as $$
  select case when jsonb_typeof(v)='number' then trim_scale((v #>> '{}')::numeric)::text
    else activity.label(v) end
$$;
create or replace function activity.sent(v jsonb, received timestamptz) returns timestamptz
language plpgsql immutable as $$
declare seconds double precision := null;
begin
  seconds := activity.id_of(v)::double precision;
  if seconds > 0 and seconds <= 8640000000000 then return to_timestamp(seconds); end if;
  return received;
exception when data_exception then return received;
end $$;

-- Match main's two offset estimates, including at daylight saving boundaries.
create or replace function activity.wall(w text, zone text, fallback timestamptz) returns timestamptz
language plpgsql stable as $$
declare
  wall timestamp;
  guess timestamptz;
begin
  if w is null or w !~ '^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$' then return fallback; end if;
  wall := w::timestamp;
  guess := wall at time zone 'UTC';
  for i in 1..2 loop
    guess := guess + (wall - (guess at time zone coalesce(zone,'US/Central')));
  end loop;
  return guess;
exception
  when invalid_parameter_value then return activity.wall(w,null,fallback);
  when data_exception then return fallback;
end $$;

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
      nullif(btrim(n.source),'') as label
    from chosen c
    left join public.callsling_numbers n on n.tracking_number_id=c.number_id
    left join metadata num on num.kind='tracking_number' and num.callsling_id=activity.id_of(c.item->'tracking_number_id')
    left join metadata via on via.kind='campaign' and via.callsling_id=activity.id_of(num.payload->'campaign_id')
    left join metadata direct on direct.kind='campaign' and c.kind='text'
      and direct.callsling_id=nullif(activity.id_of(c.item->'campaign_id'),'0')
  )
  select r.key,r.moment,
    coalesce(activity.label(r.hook->'direction'),case when r.feed<>'webhook' then activity.label(r.item->(case when r.kind='text' then 'text_type' else 'direction' end)) end),
    case when r.kind='text' and jsonb_typeof(r.item->'text_body')='string' then r.item->>'text_body' end,
    case when r.kind='call' then activity.label(r.item->'call_status') end,
    r.number_id,r.owner_id,co.client_id,r.label,rec.call_id,r.feed,r.origins,r.total
  from resolved r
  left join public.callsling_companies co on co.company_id=r.owner_id
  left join public.callsling_recordings rec on r.kind='call' and rec.call_id=r.provider_id and rec.stored_at is not null
  where before_time is null or (r.moment,r.key)<(before_time,before_id)
  order by r.moment desc,r.key desc limit page_size;
end $$;
revoke all on function public.activity_page(integer,timestamptz,text) from public,anon;
grant execute on function public.activity_page(integer,timestamptz,text) to authenticated;
