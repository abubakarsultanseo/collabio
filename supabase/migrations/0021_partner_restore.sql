begin;

create function public.restore_collabio_partner(p_admin uuid, p_partner uuid)
returns text language plpgsql set search_path = public as $$
declare
  account public.profiles;
begin
  if not exists (
    select 1 from public.profiles where id = p_admin and role = 'admin'
      and account_status = 'active' and deleted_at is null
  ) then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  select * into account from public.profiles where id = p_partner and role = 'partner' for update;
  if not found then return 'missing'; end if;
  if account.deleted_at is null then
    return case when account.account_status = 'active' then 'already_active' else 'missing' end;
  end if;
  if not exists (
    select 1 from auth.users where id = p_partner and lower(email) = lower(account.email)
      and (banned_until is null or banned_until <= now()) and deleted_at is null
  ) then return 'auth_missing'; end if;

  update public.profiles set account_status = 'active', deleted_at = null where id = p_partner;
  insert into public.request_activity(partner_id, actor_id, action_type, previous_value, new_value)
    values(p_partner, p_admin, 'partner_restored',
      jsonb_build_object('deleted_at', account.deleted_at), '{"account_status":"active"}'::jsonb);
  return 'restored';
end;
$$;

revoke all on function public.restore_collabio_partner(uuid, uuid) from public, anon, authenticated;
grant execute on function public.restore_collabio_partner(uuid, uuid) to service_role;

commit;
