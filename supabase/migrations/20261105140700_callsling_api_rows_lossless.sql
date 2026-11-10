-- Deduplication of CallSling API rows is lossless (#147, from Sol's review of #81). The first
-- store_callsling_api_rows (*_callsling_api_rows.sql) skipped a row whose payload matched, but the
-- payload isn't the row as received: jsonb can't hold a NUL, so a NUL becomes U+FFFD there, and a
-- text holding either one gave the same payload. A changed body was dropped as a duplicate.
--
-- Rows are now told apart by `body`, the row as CallSling sent it. Two different bodies are always
-- both kept; a body the same as one already stored is kept once, as before. Rows already stored
-- are unchanged, and their bodies were always written alongside their payloads, so loading the
-- same pages again still stores nothing.

create or replace function public.store_callsling_api_rows(rows jsonb)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r record;
  stored integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('public.callsling_api_rows'));
  for r in
    select * from jsonb_to_recordset(rows) as x(
      kind text, callsling_id text, feed text, read_at timestamptz, body text, payload jsonb
    )
  loop
    -- The same read already stored it (a row repeated in one read, or the pages loaded again)...
    if not exists (
      select 1 from public.callsling_api_rows v
      where v.kind = r.kind
        and v.callsling_id is not distinct from nullif(r.callsling_id, '')
        and v.read_at = r.read_at
        and v.body = r.body
    )
    -- ...or the version read just before it has the same body.
    and not exists (
      select 1 from (
        select v.body from public.callsling_api_rows v
        where v.kind = r.kind
          and v.callsling_id is not distinct from nullif(r.callsling_id, '')
          and v.read_at <= r.read_at
        order by v.read_at desc, v.stored_at desc
        limit 1
      ) before_it
      where before_it.body = r.body
    ) then
      insert into public.callsling_api_rows (kind, callsling_id, feed, read_at, body, payload)
        values (r.kind, nullif(r.callsling_id, ''), r.feed, r.read_at, r.body, r.payload);
      stored := stored + 1;
    end if;
  end loop;
  return stored;
end;
$$;
revoke all on function public.store_callsling_api_rows(jsonb) from public, anon, authenticated;
grant execute on function public.store_callsling_api_rows(jsonb) to service_role;
