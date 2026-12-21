insert into public.clients(id,name) values ('10000000-0000-4000-8000-000000000001','Example');
insert into public.callsling_companies(company_id,company_name,client_id)
values ('example','Example','10000000-0000-4000-8000-000000000001');
insert into public.callsling_numbers(tracking_number_id,phone_number,company_id)
values ('example','5550100','example');
insert into public.callsling_deliveries(headers,body,payload) values ('{}','{}','{}');
insert into public.callsling_api_rows(kind,feed,read_at,body,payload)
values ('campaign','history','2026-01-01','{}','{}');
insert into public.callsling_recordings(call_id,recording_url) values ('example','https://example.invalid');
