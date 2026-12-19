create or replace function public.set_default_address(p_address_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  perform 1 from public.profiles where id = auth.uid() for update;
  if not found then
    raise exception 'Profile not found';
  end if;

  perform 1 from public.addresses
  where id = p_address_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Address not found';
  end if;

  update public.addresses
  set is_default = false
  where user_id = auth.uid() and is_default;

  update public.addresses
  set is_default = true
  where id = p_address_id and user_id = auth.uid();
end;
$$;

revoke all on function public.set_default_address(uuid) from public;
grant execute on function public.set_default_address(uuid) to authenticated;
