-- set_role answers false, as for any save that came second, when the teammate's version has moved
-- on since the page read it, before it asks whether the role as it is now may be changed. So an
-- Admin whose page still shows a Member that an Owner has since made an Owner is told someone
-- saved first, not that only an owner changes an owner.
create or replace function public.set_role(teammate uuid, new_role public.team_role, read_version integer)
  returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    was public.team_role;
    saved integer;
  begin
    if public.my_role() is null or public.my_role() = 'member' then
      raise exception 'Only an owner or admin changes a role.' using errcode = '42501';
    end if;
    if teammate = (select auth.uid()) then
      raise exception 'Nobody changes their own role.' using errcode = '42501';
    end if;
    select t.role, t.version into was, saved from public.teammates t
      where t.user_id = teammate for update;
    if not found or saved <> read_version then
      return false;
    end if;
    if not (public.may_manage(was) and public.may_manage(new_role)) then
      raise exception 'Only an owner makes or changes an owner.' using errcode = '42501';
    end if;
    update public.teammates t
      set role = new_role, version = t.version + 1
      where t.user_id = teammate;
    return true;
  end
  $$;
