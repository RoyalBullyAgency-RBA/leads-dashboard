begin;
select plan(8);
insert into public.clients(id,name) values ('10000000-0000-0000-0000-000000000001','Review fixture');
insert into public.callsling_companies(company_id,company_name,client_id)
 values ('review-demo','Example','10000000-0000-0000-0000-000000000001');
insert into public.callsling_api_rows(kind,callsling_id,feed,read_at,body,payload)
select 'text','fixture-101','sync','2026-04-10',p::text,p from (select
 '{"text_id":"fixture-101","company_id":"review-demo","text_type":"Incoming","text_body":"Request for a second repair","sender_phone_number":"2545550987"}'::jsonb p) x;
create temporary table review as select jsonb_build_array(jsonb_build_object(
 'client_id',client_id,'contact',contact,'event_id',event_id,'occurred_at',occurred_at,
 'verdict','Inquiry','passage','second repair','revision','demo')) as batch
 from activity.contact_events where event_id='text:fixture-101';
select ok(not has_function_privilege('authenticated','activity.apply_reviews(jsonb)','execute'),'staff cannot write reviews');
select ok(not has_table_privilege('anon','activity.reviewed_events','select'),'no anonymous read');
select is((select activity.apply_reviews(batch) from review),1,'import a matched review');
select is((select activity.apply_reviews(batch) from review),1,'replay');
select is((select count(*) from activity.reader where event_id='text:fixture-101' and verdict='Inquiry' and passage='second repair'),1::bigint,'single reviewed event');
select throws_ok($q$select activity.apply_reviews(jsonb_set(batch,'{0,contact}','"9999999999"')) from review$q$,'P0001','Review does not match source or existing revision','wrong contact rejected');
select throws_ok($q$select activity.apply_reviews(jsonb_set(batch,'{0,revision}','"different"')) from review$q$,'P0001','Review does not match source or existing revision','conflict rejected');
delete from activity.reviewed_events where revision='demo';
select is((select count(*) from activity.contact_events where event_id='text:fixture-101'),1::bigint,'rollback preserves raw event');
select * from finish();
rollback;
