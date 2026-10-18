-- Stage 2: the CallSling keys now live in Lovable Cloud secrets, CALLSLING_SIGNATURE_KEY and
-- CALLSLING_API_KEY (Stefan, 2026-10-18: "since this is app-wide, the environment variable should
-- live inside Lovable"). Applied once the functions that read the secrets are deployed. Nobody
-- signed in to the app can change the keys any more, which closes Sol's P1 on the key setter.

drop function public.set_callsling_key(text, text);

alter table public.callsling_connection
  drop column signature_key,
  drop column signature_key_set_at,
  drop column api_key,
  drop column api_key_set_at;

-- The return type changes, so the function is replaced whole.
drop function public.callsling_connection_status();
create function public.callsling_connection_status()
returns table (
  api_checked_at timestamptz,
  api_checked_key_fingerprint text,
  api_check_status integer,
  api_check_message text,
  last_refused_at timestamptz,
  last_refused_reason text
)
language sql stable security definer set search_path = ''
as $$
  select
    c.api_checked_at, c.api_checked_key_fingerprint, c.api_check_status, c.api_check_message,
    c.last_refused_at, c.last_refused_reason
  from public.callsling_connection c
  where auth.uid() is not null;
$$;
revoke all on function public.callsling_connection_status() from public, anon;
grant execute on function public.callsling_connection_status() to authenticated;
