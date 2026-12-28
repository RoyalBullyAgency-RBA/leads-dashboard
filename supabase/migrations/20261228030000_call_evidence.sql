create or replace function public.contact_history(workspace uuid, anchor text, person text, until_at timestamptz)
returns jsonb stable language sql security definer set search_path='' as $$
 with matched as (
   select event_id,occurred_at,direction,status,message_body,source,item,hook,intent
   from activity.contact_events where public.is_staff() and client_id=workspace
     and contact=person and occurred_at<least(until_at,now())
 ), recent as (
   select * from matched order by occurred_at desc,event_id desc limit 100
 ), history as (
   select event_id,occurred_at,direction,status,message_body,source,
     coalesce(item->>'call_duration',hook->>'call_duration') as duration,
     case when r.gone_at is not null then 'gone' when r.stored_at is not null then 'saved'
          when r.call_id is not null then 'pending' end as recording,
     (select jsonb_agg(jsonb_build_object('speaker',lower(turn->>'speaker'),
       'text',activity.label(turn->'text')) order by position)
      from jsonb_array_elements(case when jsonb_typeof(item->'transcript')='array'
        then item->'transcript' else '[]' end) with ordinality t(turn,position)
      where activity.label(turn->'text') is not null) as turns,
     intent is not null as classified
   from recent left join public.callsling_recordings r on event_id='call:'||r.call_id
 )
 select jsonb_agg(h order by occurred_at,event_id) from history h
 where exists(select from matched where event_id=anchor)
$$;

create function public.can_play_call(workspace uuid, recording text)
returns boolean stable language sql security definer set search_path='' as $$
 select public.is_staff() and exists(
   select from activity.events e join public.callsling_recordings r on r.call_id=e.recording_key
   where e.client_id=workspace and e.event_id='call:'||recording and r.gone_at is null
 )
$$;
revoke all on function public.can_play_call from public,anon;
grant execute on function public.can_play_call to authenticated;
