-- Preserve the five-argument call via defaults. Filter before counting and paging.
drop function public.lead_page(uuid,timestamptz,timestamptz,integer,boolean);
create function public.lead_page(workspace uuid, since_at timestamptz, until_at timestamptz,
 page_index integer, show_all boolean, query_text text default '', category text default '', channel text default '', activity_filter text default '') returns jsonb stable language sql security definer set search_path='' as $$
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
), period_events as (
 select *, case when event_id like 'text:%' then 'text' else 'call' end as kind,
 lower(direction) in ('inbound','incoming') and event_id like 'call:%'
   and lower(status) in ('missed','no answer','no_answer','no-answer','unanswered') as missed
 from keyed where occurred_at>=since_at
), matches as (
 select contact, string_agg(concat_ws(' ',source,kind,status,direction,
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
 select l.*,coalesce(intent,'Unclear') as verdict,left(evidence,140) as summary,words
 from latest l join matches using(contact) left join reasons using(contact)
 where (category='' and (show_all or intent is null or intent='Inquiry'))
    or category=coalesce(intent,'Unclear')
), visible as (
 select contact,event_id,occurred_at,status,outgoing,direction,source,verdict,summary
 from classified
 where case when query_text ~ '^[+() .0-9-]+$' and query_text ~ '[0-9]' then
   contact !~ ':' and strpos(contact,activity.digits(query_text))>0
 else not exists (
   select from regexp_split_to_table(lower(query_text),'\s+') word
   where strpos(lower(concat_ws(' ',words,verdict,summary,
     case when verdict='Inquiry' then 'Service request' when contact !~ ':' then 'Contact'
       when event_id like 'text:%' then 'Unknown sender' else 'Unknown caller' end,
     case when contact !~ ':' then contact end)),word)=0
 ) end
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
