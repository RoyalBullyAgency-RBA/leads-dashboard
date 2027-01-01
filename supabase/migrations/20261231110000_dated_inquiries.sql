-- Keep reviewed analysis separate from immutable provider records. Only a privileged
-- import can write it. Pin each result to the original business and contact.
create table activity.reviewed_events (
  client_id uuid not null references public.clients(id) on delete cascade,
  contact text not null,
  event_id text not null,
  verdict text not null check (verdict in ('Inquiry','Spam','Other','Unclear')),
  passage text,
  call_summary text,
  transcript text,
  conversation_summary text,
  revision text not null check(length(revision)>0),
  segments jsonb check (segments is null or (transcript is not null and jsonb_typeof(segments)='array')),
  primary key(client_id, contact, event_id),
  check (verdict <> 'Inquiry' or nullif(btrim(passage),'') is not null),
  check (transcript is null or event_id like 'call:%')
);
alter table activity.reviewed_events enable row level security;
revoke all on activity.reviewed_events from public, anon, authenticated;

-- Use the recorded passage for an imported verdict. Unknown callers cannot
-- earn an inquiry. Unreviewed data still uses the original event evidence.
create view activity.reader as
select e.*, r.call_summary, r.transcript, r.conversation_summary, r.segments,
  coalesce(r.passage, e.evidence) as passage,
  case when e.contact=e.event_id then null
       when r.verdict is not null then nullif(r.verdict,'Unclear')
       when e.evidence ~* '^[[:space:]]*(do|can|would) you (work in|service|serve|come (out )?to) (my|our|this|the) area[?.! ]*$'
        then 'Inquiry'
       else e.intent end as verdict
from activity.contact_events e left join activity.reviewed_events r using(client_id,contact,event_id);
revoke all on activity.reader from public, anon, authenticated;

create or replace function public.lead_page(workspace uuid, since_at timestamptz, until_at timestamptz,
 page_index integer, show_all boolean, query_text text default '', category text default '', channel text default '', activity_filter text default '') returns jsonb stable language sql security definer set search_path='' as $$
with keyed as (select * from activity.reader where client_id=workspace and occurred_at<until_at and public.is_staff()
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
   hook->>'notes',hook->>'note',jsonb_path_query_array(item,'$.transcript[*].text')), ' ') as words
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
 where (query_text ~ '^[+() .0-9-]+$' and query_text ~ '[0-9]' and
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
select jsonb_build_object('name',c.name,'total',(select count(*) from latest),
 'sources',coalesce((select jsonb_agg(distinct source order by source) from period_events),'[]'),
 'count',(select count(*) from visible),'rows',coalesce((select jsonb_agg(b order by occurred_at desc,event_id desc) from batch b),'[]'))
 from public.clients c where c.id=workspace and public.is_staff() and page_index>=0 and since_at<until_at
$$;
revoke all on function public.lead_page from public,anon;
grant execute on function public.lead_page to authenticated;

create or replace function public.client_overview(workspace uuid,since_at timestamptz,until_at timestamptz,
 prior_start timestamptz default null,prior_end timestamptz default null)
returns jsonb stable language sql security definer set search_path='' as $$
with events as materialized (
 select contact,event_id,occurred_at,verdict as intent,source,direction,status,coalesce(conversation_summary,passage) as summary,
 coalesce(nullif(ours,''),tracking_number_id,'Unknown line') as line
 from activity.reader where client_id=workspace and occurred_at<until_at and public.is_staff()
), periods as (
 select 'current' as key,since_at as lo,until_at as hi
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
select jsonb_build_object('name',c.name,'linked',exists(select from public.callsling_companies where client_id=workspace))
 || (select jsonb_object_agg(key,result) from metrics)
from public.clients c where c.id=workspace and public.is_staff() and since_at<until_at
$$;
revoke all on function public.client_overview from public,anon;
grant execute on function public.client_overview to authenticated;

create or replace function public.agency_overview(since_at timestamptz, until_at timestamptz,
 prior_start timestamptz default null, prior_end timestamptz default null)
returns jsonb stable language sql security definer set search_path='' as $$
with events as materialized (
 select client_id,contact,event_id,occurred_at,verdict as intent
 from activity.reader where occurred_at<until_at and (select public.is_staff())
), periods as (
 select 'current' as key,since_at as lo,until_at as hi
 union all select 'previous',prior_start,prior_end where prior_start<prior_end and prior_end<=since_at
), people as (
 select client_id,key,contact,min(occurred_at) as earliest,
 bool_or(occurred_at>=lo) as active,
 count(*) filter(where occurred_at>=lo and event_id like 'call:%') as calls,
 bool_or(occurred_at>=lo and intent='Inquiry') as inquired
 from periods join events on occurred_at<hi group by client_id,key,contact
), totals as (
 select c.id,c.name,p.key,jsonb_build_object(
 'total',count(*) filter(where a.active),
 'inquiries',count(*) filter(where a.active and inquired),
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

create or replace function public.contact_history(workspace uuid, anchor text, person text, until_at timestamptz)
returns jsonb stable language sql security definer set search_path='' as $$
 with matched as (
   select event_id,occurred_at,direction,status,message_body,source,item,hook,verdict as intent,passage,call_summary,transcript,segments
   from activity.reader where public.is_staff() and client_id=workspace
     and contact=person and occurred_at<least(until_at,now())
 ), recent as (
   select * from matched order by (event_id=anchor) desc,occurred_at desc,event_id desc limit 100
 ), history as (
   select event_id,occurred_at,direction,status,message_body,source,
     coalesce(item->>'call_duration',hook->>'call_duration') as duration,
     case when r.gone_at is not null then 'gone' when r.stored_at is not null then 'saved'
          when r.call_id is not null then 'pending' end as recording,
     call_summary, passage, segments,
     case when transcript is not null then jsonb_build_array(jsonb_build_object('speaker',null,'text',transcript))
     else (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('start',case when jsonb_typeof(turn->'start')='number' and turn->'start'>='0'::jsonb then turn->'start' end,'end',case when jsonb_typeof(turn->'end')='number' then turn->'end' end)) || jsonb_build_object('speaker',lower(turn->>'speaker'),
       'text',activity.label(turn->'text')) order by position)
      from jsonb_array_elements(case when jsonb_typeof(item->'transcript')='array'
        then item->'transcript' else '[]' end) with ordinality t(turn,position)
      where activity.label(turn->'text') is not null) end as turns,
     intent is not null as classified
   from recent left join public.callsling_recordings r on event_id='call:'||r.call_id
 )
 select jsonb_agg(h order by occurred_at,event_id) from history h
 where exists(select from matched where event_id=anchor)
$$;

-- Offline operator only. Resolve against current links in the same transaction.
-- Replays are harmless. A conflicting revision must be withdrawn explicitly.
create function activity.apply_reviews(batch jsonb) returns integer
language plpgsql set search_path='' as $$
declare applied integer;
begin
 if jsonb_typeof(batch) is distinct from 'array' or jsonb_array_length(batch)=0
 then raise exception 'Empty review batch'; end if;
 with incoming as (
   select * from jsonb_to_recordset(batch) as x(client_id uuid, contact text, event_id text,
     occurred_at timestamptz, verdict text, passage text, call_summary text, transcript text,
     conversation_summary text, revision text, segments jsonb)
 )
 insert into activity.reviewed_events as existing
 select i.client_id,i.contact,i.event_id,i.verdict,i.passage,i.call_summary,i.transcript,
        i.conversation_summary,i.revision,i.segments
 from incoming i join activity.contact_events e using(client_id,contact,event_id,occurred_at)
 where i.contact <> i.event_id and (i.verdict <> 'Inquiry' or not exists (
   select from unnest(string_to_array(i.passage,' … ')) p
   where strpos(coalesce(case when i.event_id like 'text:%' then e.message_body else i.transcript end,''),p)=0
 ))
 on conflict (client_id,contact,event_id) do update set revision=excluded.revision
 where existing is not distinct from excluded;
 get diagnostics applied = row_count;
 if applied <> jsonb_array_length(batch) then raise exception 'Review does not match source or existing revision'; end if;
 return applied;
end $$;
revoke all on function activity.apply_reviews(jsonb) from public, anon, authenticated;
