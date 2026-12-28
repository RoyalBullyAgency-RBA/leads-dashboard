create or replace function public.client_overview(workspace uuid,since_at timestamptz,until_at timestamptz,
 prior_start timestamptz default null,prior_end timestamptz default null)
returns jsonb stable language sql security definer set search_path='' as $$
with events as materialized (
 select contact,event_id,occurred_at,intent,source,direction,status,left(evidence,140) as summary,
 coalesce(nullif(ours,''),tracking_number_id,'Unknown line') as line
 from activity.contact_events where client_id=workspace and occurred_at<until_at and public.is_staff()
), periods as (
 select 'current' as key,since_at as lo,until_at as hi
 union all select 'previous',prior_start,prior_end where prior_start<prior_end and prior_end<=since_at
), metrics as (
 select key,(
 with active as (
  select * from events where occurred_at>=lo and occurred_at<hi
 ), reasons as (
  select distinct on(contact) contact,intent,line,source,summary from events
  where occurred_at<hi and summary is not null
  order by contact,(intent is not null) desc,occurred_at desc,event_id desc
 ), people as (
  select * from (
   select distinct on(contact) contact,event_id,occurred_at,direction,status from active
   order by contact,occurred_at desc,event_id desc
  ) p left join reasons using(contact)
 ), ranked as (
  select contact,event_id,occurred_at,direction,status,summary,coalesce(intent,'Unclear') as verdict,
   row_number() over(partition by intent order by occurred_at desc,event_id desc) as position,
   row_number() over(order by occurred_at desc,event_id desc) as overall
  from people where key='current'
 ), lines as (
  select line,source,count(*) as count from people where intent='Inquiry' group by line,source
 ), calls as (
  select least(6,floor(7*extract(epoch from occurred_at-lo)/extract(epoch from hi-lo))) as bucket,count(*) as volume
  from active where event_id like 'call:%' group by 1
 )
 select jsonb_build_object('total',count(*),'inquiries',count(*) filter(where intent='Inquiry'),
 'unclear',count(*) filter(where intent is null),'spam',count(*) filter(where intent='Spam'),
 'other',count(*) filter(where intent='Other'),'calls',coalesce((select sum(volume) from calls),0),
 'recent',coalesce((select jsonb_agg(jsonb_build_object('contact',contact,'id',event_id,
 'at',occurred_at,'direction',direction,'status',status,'summary',summary,'verdict',verdict) order by overall) from ranked
 where overall<=5 or (position<=5 and verdict<>'Other')),'[]'),
 'bars',(select jsonb_agg(coalesce(volume,0) order by i) from generate_series(0,6) i left join calls on bucket=i),
 'lines',coalesce((select jsonb_agg(l order by count desc,line,source) from lines l),'[]'),
 'coverage',case when (select min(occurred_at) from events)<=lo then 'full'
 when exists(select from active) then 'partial' else 'absent' end)
 from people
 ) as result from periods
)
select jsonb_build_object('name',c.name,'linked',exists(select from public.callsling_companies where client_id=workspace))
 || (select jsonb_object_agg(key,result) from metrics)
from public.clients c where c.id=workspace and public.is_staff() and since_at<until_at
$$;
revoke all on function public.client_overview from public,anon;
grant execute on function public.client_overview to authenticated;
