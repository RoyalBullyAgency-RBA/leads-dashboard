alter table public.callsling_companies add column link_version integer not null default 0;
create function activity.bump_link_version() returns trigger language plpgsql set search_path='' as $$
begin
  new.link_version := old.link_version + 1;
  return new;
end $$;
create trigger bump_link_version before update of client_id on public.callsling_companies
for each row when (old.client_id is distinct from new.client_id) execute function activity.bump_link_version();

create table public.client_creations (
 client_id uuid primary key, actor uuid not null, companies text[] not null,
 created_at timestamptz not null default now()
);
alter table public.client_creations enable row level security;
revoke all on public.client_creations from public,anon,authenticated;
grant select on public.client_creations to authenticated;
create policy managers_read on public.client_creations for select to authenticated
using ((select public.my_role()) in ('owner','admin'));

create function public.company_catalog() returns jsonb stable language sql security definer set search_path='' as $$
with counts as (
 select company_id,count(*) filter(where event_id like 'call:%') as calls,
 count(*) filter(where event_id like 'text:%') as texts
 from activity.events group by company_id
), phones as (
 select company_id,array_agg(distinct phone_number order by phone_number) as numbers
 from public.callsling_numbers group by company_id
), options as (
 select c.company_id as company,c.company_name as name,c.link_version as version,
 cl.name as owner,coalesce(p.numbers,'{}') as numbers,coalesce(e.calls,0) as calls,coalesce(e.texts,0) as texts
 from public.callsling_companies c left join public.clients cl on cl.id=c.client_id
 left join counts e using(company_id) left join phones p using(company_id)
)
select coalesce(jsonb_agg(options order by owner is not null,name,company),'[]')
from options where (select public.my_role()) in ('owner','admin')
$$;

create function public.create_client(business text,claims jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare
 clean text := btrim(regexp_replace(business,'\s+',' ','g'));
 chosen text[];
 made uuid;
begin
 perform 1 from public.teammates where user_id=auth.uid() and role in ('owner','admin') for share;
 if not found then return 'denied'; end if;
 if nullif(clean,'') is null then return 'blank'; end if;
 if jsonb_typeof(claims) is distinct from 'array' then return 'stale'; end if;
 -- Existing installations can contain duplicate display names. Serialize new names only.
 perform pg_advisory_xact_lock(hashtext(lower(clean)));
 if exists(select from public.clients where lower(btrim(regexp_replace(name,'\s+',' ','g')))=lower(clean))
 then return 'duplicate'; end if;
 select array(
   select c.company_id from public.callsling_companies c
   where c.client_id is null and exists (
     select from jsonb_array_elements(claims) x where x->>'company'=c.company_id
     and x->'version'=to_jsonb(c.link_version))
   order by c.company_id for update
 ) into chosen;
 if cardinality(chosen)<>jsonb_array_length(claims) then return 'stale'; end if;
 insert into public.clients(name) values(clean) returning id into made;
 update public.callsling_companies set client_id=made where company_id=any(chosen);
 insert into public.client_creations(client_id,actor,companies) values(made,auth.uid(),chosen);
 return made::text;
end $$;
revoke all on function public.company_catalog(),public.create_client(text,jsonb) from public,anon;
grant execute on function public.company_catalog(),public.create_client(text,jsonb) to authenticated;
