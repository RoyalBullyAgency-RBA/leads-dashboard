-- Verify that a reviewed passage and a raw event can coexist across future upgrades.
insert into activity.reviewed_events(client_id,contact,event_id,verdict,passage,revision)
select id,'5550000000','text:review-fixture','Inquiry','Do you service this area?','fixture'
from public.clients order by id limit 1;
