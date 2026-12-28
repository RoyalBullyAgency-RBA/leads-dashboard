create function public.agency_overview(since_at timestamptz, until_at timestamptz,
 prior_start timestamptz default null, prior_end timestamptz default null)
returns jsonb stable language sql security definer set search_path='' as $$
with events as materialized (
 select client_id,contact,event_id,occurred_at,intent,evidence is not null as summarized
 from activity.contact_events where occurred_at<until_at and (select public.is_staff())
), periods as (
 select 'current' as key,since_at as lo,until_at as hi
 union all select 'previous',prior_start,prior_end where prior_start<prior_end and prior_end<=since_at
), people as (
 select client_id,key,contact,min(occurred_at) as earliest,
 bool_or(occurred_at>=lo) as active,
 count(*) filter(where occurred_at>=lo and event_id like 'call:%') as calls,
 (array_agg(intent order by occurred_at desc,event_id desc)
   filter(where summarized and intent is not null))[1] as reason
 from periods join events on occurred_at<hi group by client_id,key,contact
), totals as (
 select c.id,c.name,p.key,jsonb_build_object(
 'total',count(*) filter(where a.active),
 'inquiries',count(*) filter(where a.active and reason='Inquiry'),
 'calls',coalesce(sum(calls),0),
 'coverage',case when min(earliest)<=lo then 'full' when bool_or(a.active) then 'partial' else 'absent' end
 ) as figures
 from public.clients c cross join periods p left join people a on a.client_id=c.id and a.key=p.key
 group by c.id,c.name,p.key,lo
), cards as (
 select id,name,jsonb_object_agg(key,figures) as metrics from totals group by id,name
)
select coalesce(jsonb_agg(cards order by name,id),'[]') from cards
where (select public.is_staff()) and since_at<until_at
$$;
revoke all on function public.agency_overview from public,anon;
grant execute on function public.agency_overview to authenticated;
