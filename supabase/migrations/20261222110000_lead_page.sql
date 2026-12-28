-- Share M2's exact event resolution with the contact rollup.
create view activity.events(event_id,occurred_at,direction,message_body,status,tracking_number_id,
 company_id,client_id,source,recording_key,shown_feed,feeds,versions,item,hook) as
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
    coalesce(r.label,s.ours,r.phone,'No tracking number'),rec.call_id,r.feed,r.origins,r.total,r.item,r.hook
  from resolved r
  left join seen s on lower(r.way)='outbound' and s.number_id=r.number_id
  left join public.callsling_companies co on co.company_id=r.owner_id
  left join public.callsling_recordings rec on r.kind='call' and rec.call_id=r.provider_id and rec.stored_at is not null
;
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
  select a.event_id,a.occurred_at,a.direction,a.message_body,a.status,a.tracking_number_id,a.company_id,a.client_id,a.source,a.recording_key,a.shown_feed,a.feeds,a.versions from activity.events a
  where before_time is null or (a.occurred_at,a.event_id)<(before_time,before_id)
  order by a.occurred_at desc,a.event_id desc limit page_size;
end $$;
revoke all on function public.activity_page(integer,timestamptz,text) from public,anon;
grant execute on function public.activity_page(integer,timestamptz,text) to authenticated;

create function activity.intent(body text) returns text immutable language sql as $$
 select case
 when body ~* '\m(we offer|we sell|grow your business|automated message|press [1-9] to|reply stop to unsubscribe)\M' then 'Spam'
 when body ~* '\m(existing customer|my invoice|our invoice|already scheduled|wrong number|my existing appointment|your supplier)\M' then 'Other'
 when body ~* '\m(need|want|request|looking for|can you|could you|please|schedule|book|get|how much|what do you charge)\M.{0,75}\m(repair|replace|install|installation|replacement|quote|estimate|inspection|service|tune-up|appointment|fix|visit)\M'
 and body !~* '\m(no|not|don''t|do not|cancel)\M' then 'Inquiry' end
$$;

create function public.lead_page(workspace uuid, since_at timestamptz, until_at timestamptz,
 page_index integer, show_all boolean) returns jsonb stable language sql security definer set search_path='' as $$
with events as (
 select e.*, lower(direction) in ('outbound','outgoing','sent') as outgoing,
 activity.digits(coalesce(activity.label(item->field),activity.label(hook->field))) as sender,
 activity.digits(coalesce(activity.label(item->'tracking_phone_number'),activity.label(hook->'tracking_phone_number'))) as tracking,
 activity.digits(n.phone_number) as ours
 from activity.events e
 cross join lateral (select case when event_id like 'text:%' then 'sender_phone_number' else 'caller_phone_number' end as field) f
 left join public.callsling_numbers n using(tracking_number_id)
 where e.client_id=workspace and occurred_at<until_at and public.is_staff()
), contacts as (
 select *, case when outgoing and sender=ours then tracking when sender is distinct from tracking then sender end as digits,
 case when event_id like 'call:%' then (
   select string_agg(activity.label(turn->'text'),' ' order by position)
   from jsonb_array_elements(case when jsonb_typeof(item->'transcript')='array'
     then item->'transcript' else '[]' end) with ordinality t(turn,position)
   where lower(turn->>'speaker')='customer'
     or (lower(turn->>'speaker')='caller' and lower(direction) in ('incoming','inbound'))
 ) when lower(direction) in ('incoming','inbound','received') then nullif(btrim(message_body),'') end as evidence
 from events
), keyed as (
 select *,case when digits ~ '^[0-9]{7,15}$' and digits !~ '^0+$' and digits is distinct from ours then digits else event_id end as contact,
 activity.intent(evidence) as intent from contacts
), latest as (
 select distinct on(contact) contact,event_id,occurred_at, status, outgoing,direction,source
 from keyed where occurred_at>=since_at order by contact,occurred_at desc,event_id desc
), reasons as (
 select distinct on(contact) contact,intent,evidence from keyed where evidence is not null
 order by contact,(intent is not null) desc,occurred_at desc,event_id desc
), visible as (
 select l.*,coalesce(intent,'Unclear') as verdict,left(evidence,140) as summary
 from latest l left join reasons using(contact) where show_all or intent is null or intent='Inquiry'
), batch as (
 select * from visible order by occurred_at desc,event_id desc limit 25 offset 25::bigint*page_index
)
select jsonb_build_object('name',c.name,'total',(select count(*) from latest),
 'count',(select count(*) from visible),'rows',coalesce((select jsonb_agg(b order by occurred_at desc,event_id desc) from batch b),'[]'))
 from public.clients c where c.id=workspace and public.is_staff() and page_index>=0 and since_at<until_at
$$;
revoke all on function public.lead_page from public,anon;
grant execute on function public.lead_page to authenticated;
