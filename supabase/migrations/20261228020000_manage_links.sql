create or replace function public.company_catalog() returns jsonb stable language sql security definer set search_path='' as $$
with counts as (
 select company_id,count(*) filter(where event_id like 'call:%') as calls,
 count(*) filter(where event_id like 'text:%') as texts
 from activity.events group by company_id
), phones as (
 select company_id,array_agg(distinct phone_number order by phone_number) as numbers
 from public.callsling_numbers group by company_id
), options as (
 select c.company_id as company,c.company_name as name,c.link_version as version,
 c.client_id as workspace,cl.name as owner,coalesce(p.numbers,'{}') as numbers,coalesce(e.calls,0) as calls,coalesce(e.texts,0) as texts
 from public.callsling_companies c left join public.clients cl on cl.id=c.client_id
 left join counts e using(company_id) left join phones p using(company_id)
)
select coalesce(jsonb_agg(options order by owner is not null,name,company),'[]')
from options where (select public.my_role()) in ('owner','admin')
$$;

create table public.link_changes (
 workspace uuid not null, actor uuid not null, added text[] not null, removed text[] not null,
 changed_at timestamptz not null default now()
);
alter table public.link_changes enable row level security;
revoke all on public.link_changes from public,anon,authenticated;
grant select on public.link_changes to authenticated;
create policy managers_read on public.link_changes for select to authenticated
using ((select public.my_role()) in ('owner','admin'));

create function public.change_links(workspace uuid, additions jsonb, removals jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare
 added_ids text[];
 removed_ids text[];
begin
 perform 1 from public.teammates where user_id=auth.uid() and role in ('owner','admin') for share;
 if not found then return 'denied'; end if;
 perform 1 from public.clients where id=workspace for key share;
 if not found or jsonb_typeof(additions) is distinct from 'array'
    or jsonb_typeof(removals) is distinct from 'array' then return 'stale'; end if;

 -- Lock in the same order as creation. Each company must match once, including after a lock wait.
 with locked as (
   select c.company_id,c.client_id from public.callsling_companies c
   where (c.client_id is null and exists (
     select from jsonb_array_elements(additions) x where x->>'company'=c.company_id
       and x->'version'=to_jsonb(c.link_version)))
   or (c.client_id=workspace and exists (
     select from jsonb_array_elements(removals) x where x->>'company'=c.company_id
       and x->'version'=to_jsonb(c.link_version)))
   order by c.company_id for update
 )
 select array(select company_id from locked where client_id is null),
        array(select company_id from locked where client_id=workspace)
 into added_ids,removed_ids;
 if cardinality(added_ids)<>jsonb_array_length(additions)
 or cardinality(removed_ids)<>jsonb_array_length(removals) then return 'stale'; end if;
 if cardinality(added_ids)+cardinality(removed_ids)>0 then
   update public.callsling_companies set client_id=case when client_id is null then workspace end
   where company_id=any(added_ids) or company_id=any(removed_ids);
   insert into public.link_changes(workspace,actor,added,removed)
   values(workspace,auth.uid(),added_ids,removed_ids);
 end if;
 return 'saved';
end $$;
revoke all on function public.change_links from public,anon;
grant execute on function public.change_links to authenticated;
