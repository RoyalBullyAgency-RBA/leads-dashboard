-- Removing a CallSling Call Reports import (#40, #44). A soft remove: the import and its rows stay,
-- marked with who removed it and when, and the views stop counting its rows at once (they read
-- only imports whose removed_at is null). The callsling-import edge function calls this with the
-- service role once it has checked the user's token, so the browser can't write either table.
--
-- One row back: whether an earlier removal had already done it (then its who and when are kept),
-- and when and by whom it was removed. No row when there is no such import.
create function public.remove_callsling_import(
  target_import uuid,
  remover uuid,
  remover_email text
)
returns table (already boolean, removed_at timestamptz, removed_by uuid, removed_by_email text)
language plpgsql volatile set search_path = ''
as $$
begin
  return query
    update public.callsling_imports i
      set removed_at = now(), removed_by = remover, removed_by_email = remover_email
      where i.id = target_import and i.removed_at is null
      returning false, i.removed_at, i.removed_by, i.removed_by_email;
  if found then return; end if;
  return query
    select true, i.removed_at, i.removed_by, i.removed_by_email
      from public.callsling_imports i
      where i.id = target_import;
end;
$$;
revoke all on function public.remove_callsling_import(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.remove_callsling_import(uuid, uuid, text) to service_role;
