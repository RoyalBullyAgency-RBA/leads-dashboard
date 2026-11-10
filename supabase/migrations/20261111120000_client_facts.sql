-- A Client's Facts (#187, spec #186 stories 1–6, 8–11, 13–16, 25; Implementation Decisions "Facts
-- live in a new table" and "A trigger resets status").
--
-- One row per Client and Fact key. The keys are a fixed list in the app (src/lib/facts.ts), so a
-- later Fact needs no migration. A missing row is None yet. A row holds either a value (JSON: a
-- string for every Fact so far) or None with a reason, never both. A value is Suggested or
-- Confirmed, with its source as free text and a proof link; a Confirmed one names who confirmed
-- it. Who entered it and when, and when it was confirmed, are the database's to set.
--
-- A value written, whoever writes it and however (the app, an edge function, Claude's data step
-- through the database), is Suggested: a new row always starts so, and a changed value goes back
-- to it, its confirmation cleared. Confirming is a write of its own, so it is logged on its own.
--
-- Every add, change and removal is logged in the Client's History (*_config_history.sql): the
-- value under the Fact's key ("None: <reason>" for None), and its status ("Suggested", "Confirmed
-- by Michael"), source and proof link under the key and the part ("ein/status"). A Fact never moves
-- to another Client or key, and the table is never truncated, so nothing goes unlogged.
--
-- Access rules stay deferred (#12): anyone signed in reads and writes Facts; the anon role gets
-- nothing. The browser names a Fact's Client and key once, then changes its value, reason,
-- source, proof link and confirmation, and removes it to make it None yet again.

create table public.client_facts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  key text not null check (key ~ '^[a-z][a-z0-9_]*$'),
  value jsonb check (
    jsonb_typeof(value) <> 'null'
    and (jsonb_typeof(value) <> 'string' or btrim(value #>> '{}') <> '')
  ),
  none_reason text check (btrim(none_reason) <> ''),
  status text check (status in ('suggested', 'confirmed')),
  source text check (btrim(source) <> ''),
  proof_url text check (proof_url ~* '^https?://\S+$'),
  confirmed_by text check (btrim(confirmed_by) <> ''),
  confirmed_at timestamptz,
  entered_by text,
  entered_at timestamptz not null default now(),
  constraint client_facts_one_per_key unique (client_id, key),
  -- A value or None with a reason.
  constraint client_facts_value_or_none check ((value is null) <> (none_reason is null)),
  -- Only a value has a status, a source and a proof link.
  constraint client_facts_status_of_value check ((value is null) = (status is null)),
  constraint client_facts_source_of_value check (
    value is not null or (source is null and proof_url is null)
  ),
  -- A Confirmed value says who confirmed it, and when.
  constraint client_facts_confirmed_by_whom check (
    coalesce(status = 'confirmed', false) = (confirmed_by is not null)
    and (confirmed_by is null) = (confirmed_at is null)
  )
);
alter table public.client_facts enable row level security;
create policy "Signed-in users read Facts" on public.client_facts
  for select to authenticated using (true);
create policy "Signed-in users add Facts" on public.client_facts
  for insert to authenticated with check (true);
create policy "Signed-in users change Facts" on public.client_facts
  for update to authenticated using (true) with check (true);
create policy "Signed-in users remove Facts" on public.client_facts
  for delete to authenticated using (true);
revoke all on public.client_facts from public, anon, authenticated;
grant select, delete on public.client_facts to authenticated;
grant insert (client_id, key, value, none_reason, source, proof_url),
  update (value, none_reason, source, proof_url, status, confirmed_by)
  on public.client_facts to authenticated;

-- Before each write: a value new or changed is Suggested, entered by whoever wrote it, now; a
-- Fact confirmed is dated now; anything else keeps what it had.
create function public.set_client_fact_status()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
  value_changed boolean := tg_op = 'INSERT' or old.value is distinct from new.value;
begin
  if value_changed or old.none_reason is distinct from new.none_reason then
    new.entered_by := who;
    new.entered_at := now();
  else
    new.entered_by := old.entered_by;
    new.entered_at := old.entered_at;
  end if;
  if value_changed then
    new.status := case when new.value is null then null else 'suggested' end;
  end if;
  if new.status is distinct from 'confirmed' then
    new.confirmed_by := null;
    new.confirmed_at := null;
  elsif tg_op = 'UPDATE' and old.status = 'confirmed'
      and old.confirmed_by is not distinct from new.confirmed_by then
    new.confirmed_at := old.confirmed_at;
  else
    new.confirmed_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.set_client_fact_status() from public, anon, authenticated;
create trigger set_client_fact_status
  before insert or update on public.client_facts
  for each row execute function public.set_client_fact_status();

-- A Fact as its History shows it: its value as text, or None with its reason.
create function public.client_fact_text(value jsonb, none_reason text)
returns text
language sql immutable
set search_path = ''
as $$
  select case when value is null then 'None: ' || none_reason else value #>> '{}' end
$$;
revoke all on function public.client_fact_text(jsonb, text) from public, anon, authenticated;

create function public.client_fact_status_text(status text, confirmed_by text)
returns text
language sql immutable
set search_path = ''
as $$
  select case status when 'suggested' then 'Suggested'
    when 'confirmed' then 'Confirmed by ' || confirmed_by end
$$;
revoke all on function public.client_fact_status_text(text, text) from public, anon, authenticated;

-- After each write: a Fact added with each part it has, changed part by part, or removed.
create function public.log_client_fact_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := nullif(auth.jwt() ->> 'email', '');
begin
  if tg_op = 'DELETE' then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, changed_by)
      values (old.client_id, 'client_facts', old.id::text, old.key, 'removed',
        public.client_fact_text(old.value, old.none_reason), who);
    return null;
  end if;
  if tg_op = 'INSERT' then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, after, changed_by)
      values (new.client_id, 'client_facts', new.id::text, new.key, 'added',
        public.client_fact_text(new.value, new.none_reason), who);
  -- Compared as stored, not as History shows them: a JSON number and a string with its digits, or
  -- the value "None: Sold" and None with the reason Sold, read the same but differ (#204, F2).
  elsif old.value is distinct from new.value or old.none_reason is distinct from new.none_reason then
    insert into public.config_changes
      (client_id, table_name, row_id, field, change, before, after, changed_by)
      values (new.client_id, 'client_facts', new.id::text, new.key, 'changed',
        public.client_fact_text(old.value, old.none_reason),
        public.client_fact_text(new.value, new.none_reason), who);
  end if;
  insert into public.config_changes
    (client_id, table_name, row_id, field, change, before, after, changed_by)
    select new.client_id, 'client_facts', new.id::text, new.key || '/' || d.part, 'changed',
      d.before, d.after, who
    from (values
        (1, 'status',
          case when tg_op = 'UPDATE' then public.client_fact_status_text(old.status, old.confirmed_by) end,
          public.client_fact_status_text(new.status, new.confirmed_by)),
        (2, 'source', case when tg_op = 'UPDATE' then old.source end, new.source),
        (3, 'proof_url', case when tg_op = 'UPDATE' then old.proof_url end, new.proof_url)
      ) as d (n, part, before, after)
    where d.before is distinct from d.after
    order by d.n;
  return null;
end;
$$;
revoke all on function public.log_client_fact_change() from public, anon, authenticated;
create trigger log_client_fact_change
  after insert or update or delete on public.client_facts
  for each row execute function public.log_client_fact_change();

-- A Fact stays with its Client and key, which its History is filed under, and the table is never
-- truncated, which would fire no row trigger.
create trigger refuse_client_facts_move
  before update on public.client_facts
  for each row when (old.client_id is distinct from new.client_id or old.key is distinct from new.key
    or old.id is distinct from new.id)
  execute function public.refuse_unlogged_config_change();
create trigger refuse_client_facts_truncate
  before truncate on public.client_facts
  for each statement execute function public.refuse_unlogged_config_change();
