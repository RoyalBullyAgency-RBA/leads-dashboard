-- On large histories a nested loop repeatedly expands the provider views for each
-- contact. Discourage it only inside these reads. Keep current mappings, roles
-- and reviewed corrections visible without a separate refresh job.
-- All time uses an unbounded lower limit. Only the chart needs finite UTC days.
create or replace function public.lead_page(workspace uuid, since_at timestamptz, until_at timestamptz,
 page_index integer, show_all boolean, query_text text default '', category text default '', channel text default '', activity_filter text default '') returns jsonb stable language sql security definer set search_path='' set enable_nestloop=off as $$
with keyed as materialized (
 select contact,event_id,occurred_at,status,outgoing,direction,source,verdict,passage,
 conversation_summary,recording_key,
 case when query_text<>'' then message_body end as message_body,
 case when query_text<>'' then item end as item,
 case when query_text<>'' then hook end as hook,
 case when query_text<>'' then call_summary end as call_summary,
 case when query_text<>'' then transcript end as transcript
 from activity.reader where client_id=workspace and occurred_at<until_at and (select public.is_staff())
), latest as (
 select distinct on(contact) contact,event_id,occurred_at, status, outgoing,direction,source
 from keyed where occurred_at>=since_at order by contact,occurred_at desc,event_id desc
), reasons as (
 select distinct on(contact) contact,verdict as intent,passage as evidence,
 case when verdict='Inquiry' then event_id end as evidence_id,
 case when verdict='Inquiry' then source end as inquiry_source
 from keyed where occurred_at>=since_at and (passage is not null or verdict is not null)
 order by contact,(verdict='Inquiry') desc nulls last,
   case when verdict='Inquiry' then occurred_at end, occurred_at desc,event_id
), narratives as (
 select distinct on(contact) contact,conversation_summary
 from keyed where conversation_summary is not null order by contact,occurred_at desc,event_id desc
), period_events as (
 select *, case when event_id like 'text:%' then 'text' else 'call' end as kind,
 lower(direction) in ('inbound','incoming') and event_id like 'call:%'
   and lower(status) in ('missed','no answer','no_answer','no-answer','unanswered') as missed
 from keyed where occurred_at>=since_at
), matches as (
 select contact, string_agg(concat_ws(' ',source,kind,status,direction,call_summary,transcript,
   case when outgoing then 'Outgoing' when lower(direction) in ('incoming','inbound','received') then 'Incoming' end,
   case when missed then 'Missed call' end,
   case when recording_key is not null then 'Recording' end,
   message_body,item->>'notes',item->>'note',item->>'title',item->>'summary',
   hook->>'notes',hook->>'note',jsonb_path_query_array(item,'$.transcript[*].text')), ' ') filter(where query_text<>'') as words
 from period_events
 where (channel='' or source=channel) and
   case activity_filter when 'Missed calls' then missed when 'Recordings' then recording_key is not null
     when 'Calls' then kind='call' when 'Texts' then kind='text' else activity_filter='' end
 group by contact
), classified as (
 select l.*,evidence_id,inquiry_source,coalesce(intent,'Unclear') as verdict,
   coalesce(conversation_summary,evidence) as summary,words
 from latest l join matches using(contact) left join reasons using(contact) left join narratives using(contact)
 where (category='' and (show_all or intent is null or intent='Inquiry'))
    or category=coalesce(intent,'Unclear')
), visible as (
 select contact,event_id,occurred_at,status,outgoing,direction,coalesce(inquiry_source,source) as source,verdict,summary,evidence_id
 from classified
 where query_text='' or (query_text ~ '^[+() .0-9-]+$' and query_text ~ '[0-9]' and
   contact !~ ':' and strpos(contact,activity.digits(query_text))>0)
 or not exists (
   select from regexp_split_to_table(lower(query_text),'\s+') word
   where strpos(lower(concat_ws(' ',words,verdict,summary,
     case when verdict='Inquiry' then 'Service request' when contact !~ ':' then 'Contact'
       when event_id like 'text:%' then 'Unknown sender' else 'Unknown caller' end,
     case when contact !~ ':' then contact end)),word)=0
 )
), batch as (
 select * from visible order by occurred_at desc,event_id desc limit 25 offset 25::bigint*page_index
)
select jsonb_build_object('name',c.name,
 'first_day',(select (min(occurred_at) at time zone 'UTC')::date from keyed),
 'last_day',(select (max(occurred_at) at time zone 'UTC')::date from keyed),
 'total',(select count(*) from latest),
 'sources',coalesce((select jsonb_agg(distinct source order by source) from period_events),'[]'),
 'count',(select count(*) from visible),'rows',coalesce((select jsonb_agg(b order by occurred_at desc,event_id desc) from batch b),'[]'))
 from public.clients c where c.id=workspace and (select public.is_staff()) and page_index>=0 and since_at<until_at
$$;
revoke all on function public.lead_page from public,anon;
grant execute on function public.lead_page to authenticated;

create or replace function public.client_overview(workspace uuid,since_at timestamptz,until_at timestamptz,
 prior_start timestamptz default null,prior_end timestamptz default null)
returns jsonb stable language sql security definer set search_path='' set enable_nestloop=off as $$
with events as materialized (
 select contact,event_id,occurred_at,verdict as intent,source,direction,status,coalesce(conversation_summary,passage) as summary,
 coalesce(nullif(ours,''),tracking_number_id,'Unknown line') as line
 from activity.reader where client_id=workspace and occurred_at<until_at and (select public.is_staff())
), bounds as (
 select (min(occurred_at) at time zone 'UTC')::date as first_day,
        (max(occurred_at) at time zone 'UTC')::date as last_day from events
), periods as (
 select 'current' as key,
 case when since_at='-infinity' then first_day::timestamp at time zone 'UTC' else since_at end as lo,
 case when since_at='-infinity' then (last_day+1)::timestamp at time zone 'UTC' else until_at end as hi
 from bounds
 union all select 'previous',prior_start,prior_end where prior_start<prior_end and prior_end<=since_at
), metrics as (
 select key,(
 with active as (
  select * from events where occurred_at>=lo and occurred_at<hi
 ), reasons as (
  select distinct on(contact) contact,intent,line,source,summary from events
  where occurred_at>=lo and occurred_at<hi and (summary is not null or intent is not null)
  order by contact,(intent='Inquiry') desc nulls last,
    case when intent='Inquiry' then occurred_at end, occurred_at desc,event_id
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
select jsonb_build_object('name',c.name,'first_day',bounds.first_day,'last_day',bounds.last_day,'linked',exists(select from public.callsling_companies where client_id=workspace))
 || (select jsonb_object_agg(key,result) from metrics)
from public.clients c cross join bounds where c.id=workspace and (select public.is_staff()) and since_at<until_at
$$;
revoke all on function public.client_overview from public,anon;
grant execute on function public.client_overview to authenticated;
alter function public.contact_history(uuid,text,text,timestamptz) set enable_nestloop=off;
