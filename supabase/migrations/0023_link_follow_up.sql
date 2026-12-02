begin;

create function public.collabio_link_follow_up(p_message uuid, p_admin uuid, p_request uuid, p_body text, p_notify boolean, p_email boolean)
returns text language plpgsql set search_path = '' as $$
declare
  r public.requests;
  recipient uuid;
begin
  if not exists (select 1 from public.profiles where id=p_admin and role='admin' and account_status='active' and deleted_at is null)
    then return 'denied'; end if;
  select * into r from public.requests where id=p_request and status='live' for share;
  if not found or p_admin not in (r.sender_id,r.receiver_id)
    or not exists(select 1 from public.listed_partnerships where id=r.partnership_id)
    or not exists(select 1 from public.request_link_health where request_id=p_request and (removed_at is not null or link_status='verified_anchor_changed'))
    then return 'unavailable'; end if;
  if (not p_notify and not p_email) or length(btrim(p_body)) not between 1 and 2000
    then return 'invalid'; end if;
  recipient := case when r.sender_id=p_admin then r.receiver_id else r.sender_id end;
  if not exists(select 1 from public.profiles where id=recipient and account_status='active' and deleted_at is null)
    then return 'unavailable'; end if;

  insert into public.request_activity(id,request_id,partner_id,actor_id,action_type,new_value)
    values(p_message,p_request,r.partner_id,p_admin,'link_follow_up',
      jsonb_build_object('in_app',p_notify,'email_requested',p_email))
    on conflict(id) do nothing;
  if not found then return 'already_processed'; end if;
  if p_notify then
    insert into public.notifications(recipient_id,actor_id,request_id,type,title,description)
      values(recipient,p_admin,p_request,'link_follow_up','Link follow-up',p_body);
  end if;
  return recipient::text;
end;
$$;
revoke all on function public.collabio_link_follow_up(uuid,uuid,uuid,text,boolean,boolean) from public, anon, authenticated;
grant execute on function public.collabio_link_follow_up(uuid,uuid,uuid,text,boolean,boolean) to service_role;

commit;
