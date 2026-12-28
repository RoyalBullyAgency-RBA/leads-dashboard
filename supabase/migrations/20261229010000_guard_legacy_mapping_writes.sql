-- Older installations granted direct writes to every staff account. Keep the
-- service writer and the role-checked create_client and change_links functions.
revoke insert, update, delete on public.clients, public.callsling_companies,
  public.callsling_numbers from public, anon, authenticated;
