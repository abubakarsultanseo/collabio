begin;

alter table public.profiles add column connection_code uuid not null default gen_random_uuid() unique;
alter table public.profiles add column private_directory boolean not null default false;
alter table public.partnerships add column workspace_private boolean not null default false;
alter table public.invitations add column invitation_kind text not null default 'partner'
  check (invitation_kind in ('partner','team'));
drop index public.invitations_one_pending_per_email;
create unique index invitations_one_pending_per_sender_kind_email
  on public.invitations(invited_by, invitation_kind, lower(email)) where status='pending';

create table public.collabio_team_members (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  member_id uuid primary key references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  check (owner_id <> member_id)
);
create index collabio_team_owner_idx on public.collabio_team_members(owner_id);

create table public.collabio_connection_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(sender_id,receiver_id),
  check (sender_id <> receiver_id)
);
create index collabio_connection_receiver_idx on public.collabio_connection_requests(receiver_id);

create table public.collabio_request_shares (
  request_id uuid primary key references public.requests(id) on delete cascade,
  token_hash text not null unique check (length(token_hash)=64),
  created_by uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.collabio_team_members enable row level security;
alter table public.collabio_connection_requests enable row level security;
alter table public.collabio_request_shares enable row level security;
revoke all on public.collabio_team_members, public.collabio_connection_requests, public.collabio_request_shares from public, anon, authenticated;
grant all on public.collabio_team_members, public.collabio_connection_requests, public.collabio_request_shares to service_role;

create or replace view public.listed_partnerships with (security_invoker = true) as
select p.* from public.partnerships p
join public.profiles a on a.id=p.user_a_id
join public.profiles b on b.id=p.user_b_id
where a.deleted_at is null and b.deleted_at is null;
revoke all on public.listed_partnerships from public, anon, authenticated;
grant select on public.listed_partnerships to service_role;

create or replace function public.is_partnership_member(target_partnership uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and exists(
    select 1 from public.partnerships p where p.id=target_partnership
    and (auth.uid() in(p.user_a_id,p.user_b_id) or (not p.workspace_private and public.is_admin()))
  )
$$;

create function public.collabio_read_request(p_request uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.requests r
    where r.id=p_request and public.is_partnership_member(r.partnership_id)
      and (public.is_admin() or not exists(
        select 1 from public.partner_permissions q where q.partner_id=auth.uid() and not q.view_requests
      ))
  )
$$;
revoke all on function public.collabio_read_request(uuid) from public, anon;
grant execute on function public.collabio_read_request(uuid) to authenticated, service_role;

create policy collabio_request_pair_scope on public.requests as restrictive for all to authenticated
  using (public.is_partnership_member(partnership_id))
  with check (public.is_partnership_member(partnership_id));
create policy collabio_comments_pair_scope on public.request_comments as restrictive for all to authenticated
  using (public.collabio_read_request(request_id)) with check (public.collabio_read_request(request_id));
drop policy if exists comments_select_with_permissions on public.request_comments;
create policy comments_select_workspace on public.request_comments for select to authenticated
  using(public.collabio_read_request(request_id));
create policy collabio_notes_pair_scope on public.request_notes as restrictive for all to authenticated
  using(public.collabio_read_request(request_id)) with check(public.collabio_read_request(request_id));
create policy collabio_activity_pair_scope on public.request_activity as restrictive for select to authenticated
  using (public.collabio_read_request(request_id) or (
    request_id is null and (
      actor_id=auth.uid() or (public.is_admin() and action_type in ('partner_restored','partner_deleted'))
    )
  ));
drop policy if exists notifications_select_own on public.notifications;
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated
  using(recipient_id=auth.uid());
create policy notifications_update_own on public.notifications for update to authenticated
  using(recipient_id=auth.uid()) with check(recipient_id=auth.uid());
create policy collabio_seo_contact_owner on public.seo_partners as restrictive for all to authenticated
  using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy collabio_limit_private_profiles on public.profiles as restrictive for select to authenticated
  using(id=auth.uid() or not private_directory);
create policy collabio_invitations_sender on public.invitations as restrictive for all to authenticated
  using(invited_by=auth.uid()) with check(invited_by=auth.uid());

-- Browser clients use the audited server routes. Pair creation is handled by the consent flow or the legacy admin RPC.
revoke insert, update, delete on public.partnerships from authenticated;
revoke insert, update, delete on public.requests from authenticated;

create or replace function public.create_partnership(peer_id uuid, partnership_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if not public.is_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
  if peer_id=auth.uid() or not exists(select 1 from public.profiles
    where id=peer_id and role='partner' and account_status='active' and not private_directory and deleted_at is null)
  then raise exception 'Choose an available partner'; end if;
  insert into public.partnerships(name,user_a_id,user_b_id,created_by)
  values(trim(partnership_name),auth.uid(),peer_id,auth.uid()) returning id into new_id;
  return new_id;
end
$$;

create function public.collabio_connect_accounts(p_user uuid,p_code uuid,p_action text)
returns uuid language plpgsql set search_path = '' as $$
declare peer uuid; connection public.collabio_connection_requests; pair_id uuid; peer_name text;
begin
  if not exists(select 1 from public.profiles where id=p_user and account_status='active' and deleted_at is null)
  then raise exception 'Active account required'; end if;
  if p_action='request' then
    select id into peer from public.profiles where connection_code=p_code and account_status='active' and deleted_at is null;
    if peer is null or peer=p_user then raise exception 'Profile unavailable'; end if;
  else
    select * into connection from public.collabio_connection_requests where id=p_code and receiver_id=p_user;
    if not found or p_action not in ('accept','decline') then raise exception 'Request unavailable'; end if;
    peer:=connection.sender_id;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(least(p_user,peer)::text||greatest(p_user,peer)::text,26));
  select id into pair_id from public.partnerships
    where least(user_a_id,user_b_id)=least(p_user,peer) and greatest(user_a_id,user_b_id)=greatest(p_user,peer);
  if pair_id is not null then return pair_id; end if;
  if p_action='decline' then
    delete from public.collabio_connection_requests where id=p_code and receiver_id=p_user;
    return null;
  end if;
  if p_action='request' then
    insert into public.collabio_connection_requests(sender_id,receiver_id) values(p_user,peer) on conflict do nothing;
    return null;
  end if;
  if not exists(select 1 from public.collabio_connection_requests where id=p_code and receiver_id=p_user) then
    raise exception 'Request unavailable';
  end if;
  select full_name into peer_name from public.profiles where id=peer and account_status='active' and deleted_at is null;
  if peer_name is null then raise exception 'Account unavailable'; end if;
  insert into public.partnerships(name,user_a_id,user_b_id,created_by,workspace_private)
    values(left(rpad(trim(peer_name),greatest(2,length(trim(peer_name))),'·'),140),p_user,peer,p_user,true)
    on conflict do nothing;
  delete from public.collabio_connection_requests where
    (sender_id=p_user and receiver_id=peer) or (sender_id=peer and receiver_id=p_user);
  select id into pair_id from public.partnerships
    where least(user_a_id,user_b_id)=least(p_user,peer) and greatest(user_a_id,user_b_id)=greatest(p_user,peer);
  return pair_id;
end
$$;
revoke all on function public.collabio_connect_accounts(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.collabio_connect_accounts(uuid,uuid,text) to service_role;

create or replace function public.accept_collabio_google_invitation(p_user uuid,p_email text,p_hash text)
returns text language plpgsql set search_path = '' as $$
declare
  invite public.invitations;
  account public.profiles;
  inviter public.profiles;
begin
  select * into invite from public.invitations
    where token_hash=p_hash and status='pending' and expires_at>now() for update;
  if not found then return 'invalid_invite'; end if;
  if lower(invite.email)<>p_email then return 'wrong_account'; end if;
  select * into account from public.profiles where id=p_user for update;
  if not found or account.role<>'partner' or account.account_status='deactivated'
    or account.deleted_at is not null or lower(account.email)<>p_email or invite.invited_by=p_user
  then return 'invalid_invite'; end if;
  select * into inviter from public.profiles where id=invite.invited_by
    and account_status='active' and deleted_at is null;
  if not found or (
    inviter.role<>'admin' and (invite.invitation_kind='team'
      or not exists(select 1 from public.collabio_team_members m where m.member_id=inviter.id
        and exists(select 1 from public.profiles o where o.id=m.owner_id and o.role='admin' and o.account_status='active')))
  ) then return 'invalid_invite'; end if;

  if invite.invitation_kind='team' then
    insert into public.collabio_team_members(owner_id,member_id) values(inviter.id,p_user)
      on conflict(member_id) do nothing;
    if not exists(select 1 from public.collabio_team_members where owner_id=inviter.id and member_id=p_user)
    then return 'invalid_invite'; end if;
  else
    insert into public.partners(profile_id) values(p_user) on conflict do nothing;
    insert into public.collaborations(partner_id,status) values(p_user,'active') on conflict do nothing;
    insert into public.memberships(partner_id,user_id,role) values(p_user,p_user,'partner') on conflict do nothing;
    insert into public.partnerships(name,user_a_id,user_b_id,created_by,workspace_private)
      values(invite.full_name,inviter.id,p_user,inviter.id,inviter.role<>'admin' or account.private_directory) on conflict do nothing;
  end if;
  if account.account_status='pending' then
    update public.profiles set full_name=invite.full_name,company=coalesce(invite.company,company),
      website=coalesce(invite.website,website),account_status='active',
      private_directory=(invite.invitation_kind='team' or inviter.role<>'admin') where id=p_user;
  end if;
  insert into public.partner_permissions(partner_id) values(p_user) on conflict do nothing;
  update public.invitations set status='accepted',accepted_at=now() where id=invite.id;
  insert into public.notifications(recipient_id,actor_id,type,title,description)
    values(inviter.id,p_user,'invitation_accepted','Invitation accepted',invite.full_name||' accepted the invitation.');
  return 'accepted';
end
$$;

create or replace function public.collabio_request_choices(p_viewer uuid)
returns table (
  id uuid, name text, counterpart_name text, avatar_url text,
  sent bigint, received bigint, unread bigint,
  sent_pending bigint, sent_live bigint, sent_cancelled bigint,
  received_pending bigint, received_live bigint, received_cancelled bigint
) language sql stable set search_path='' as $$
  select p.id,p.name,coalesce(other_side.full_name,p.name),other_side.avatar_url,
    coalesce(counts.sent,0),coalesce(counts.received,0),coalesce(counts.unread,0),
    coalesce(counts.sent_pending,0),coalesce(counts.sent_live,0),coalesce(counts.sent_cancelled,0),
    coalesce(counts.received_pending,0),coalesce(counts.received_live,0),coalesce(counts.received_cancelled,0)
  from public.listed_partnerships p
  join public.profiles u on u.id=p_viewer and u.account_status='active' and u.deleted_at is null
  left join public.profiles other_side on other_side.id=case when p.user_a_id=u.id then p.user_b_id else p.user_a_id end
  left join public.partner_permissions access on access.partner_id=u.id
  left join lateral (
    select max(updated_at) as newest,
      count(*) filter(where sender_id=u.id and status<>'cancelled') as sent,
      count(*) filter(where receiver_id=u.id and status<>'cancelled') as received,
      count(*) filter(where receiver_id=u.id and first_viewed_at is null and import_key is null and status in('new_request','overdue')) as unread,
      count(*) filter(where sender_id=u.id and status not in('live','cancelled')) as sent_pending,
      count(*) filter(where sender_id=u.id and status='live') as sent_live,
      count(*) filter(where sender_id=u.id and status='cancelled') as sent_cancelled,
      count(*) filter(where receiver_id=u.id and status not in('live','cancelled')) as received_pending,
      count(*) filter(where receiver_id=u.id and status='live') as received_live,
      count(*) filter(where receiver_id=u.id and status='cancelled') as received_cancelled
    from public.requests r where r.partnership_id=p.id and (u.role='admin' or access.view_requests is distinct from false)
  ) counts on true
  where (u.role='admin' and not p.workspace_private) or u.id in(p.user_a_id,p.user_b_id)
  order by coalesce(counts.newest,p.created_at) desc,p.id
$$;

create or replace function public.collabio_dashboard_request_totals(p_viewer uuid)
returns table (
  partnership_id uuid,
  total bigint,
  sent bigint,
  received bigint,
  live bigint,
  overdue bigint,
  awaiting_review bigint,
  received_today bigint,
  sent_today bigint
)
language sql stable set search_path = public as $$
  with viewer as (
    select id, role from public.profiles where id = p_viewer and account_status = 'active'
  ), today as (
    select date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi' as start_at
  )
  select r.partnership_id, count(*),
    count(*) filter (where r.sender_id = v.id),
    count(*) filter (where r.receiver_id = v.id),
    count(*) filter (where r.status = 'live'),
    count(*) filter (
      where r.status not in ('live', 'removed', 'rejected')
        and (r.was_overdue or r.status = 'overdue'
          or (r.import_key is null and r.first_viewed_at is null and r.deadline_at < now()))
    ),
    count(*) filter (
      where r.receiver_id = v.id and r.import_key is null
        and r.first_viewed_at is null and r.status = 'new_request'
    ),
    count(*) filter (
      where r.receiver_id = v.id and not r.import_date_unknown and r.created_at >= today.start_at
    ),
    count(*) filter (
      where r.sender_id = v.id and not r.import_date_unknown and r.created_at >= today.start_at
    )
  from public.requests r
  join public.partnerships p on p.id = r.partnership_id
  cross join viewer v
  cross join today
  where r.status <> 'cancelled' and (
    (v.role = 'admin' and not p.workspace_private) or (
      v.id in (p.user_a_id, p.user_b_id)
      and not exists (
        select 1 from public.partner_permissions permission
        where permission.partner_id = v.id and not permission.view_requests
      )
    )
  )
  group by r.partnership_id;
$$;

create or replace function public.collabio_dashboard_today(p_viewer uuid)
returns jsonb language sql stable set search_path = '' as $$
  with viewer as (
    select u.id, u.role, coalesce(t.timezone, 'Asia/Karachi') as zone,
      (u.role = 'admin' or a.view_requests is distinct from false) as can_read
    from public.profiles u
    left join public.partner_permissions a on a.partner_id = u.id
    left join public.collabio_user_preferences t on t.user_id = u.id
    where u.id = p_viewer and u.account_status = 'active' and u.deleted_at is null
  ), scope as (
    select p.id from public.listed_partnerships p cross join viewer v
    where v.can_read and ((v.role = 'admin' and not p.workspace_private) or v.id in (p.user_a_id, p.user_b_id))
  ), totals as (
    select count(*) filter (where r.receiver_id = v.id and r.status in ('new_request','seen','reviewing','overdue') and r.import_key is null) as waiting,
      count(*) filter (where r.receiver_id = v.id and r.status in ('new_request','seen','reviewing','overdue')
        and r.deadline_at >= now() and (r.deadline_at at time zone v.zone)::date = (now() at time zone v.zone)::date) as deadline_today,
      count(*) filter (where r.status = 'live' and (h.removed_at is not null or h.link_status = 'verified_anchor_changed')) as links_changed
    from public.requests r join scope s on s.id = r.partnership_id
    cross join viewer v left join public.request_link_health h on h.request_id = r.id
  )
  select jsonb_build_object('waiting',totals.waiting,'deadlineToday',totals.deadline_today,'linksChanged',totals.links_changed,
    'unreadChats', public.collabio_chat_unread_total(p_viewer))
  from totals where exists(select 1 from viewer)
$$;

create or replace function public.collabio_chat_topic_access(p_topic text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.is_active_user() and (
    p_topic='collabio-changes-'||auth.uid()::text or exists (select 1 from public.collabio_direct_topics d
      where d.topic=p_topic and auth.uid() in (d.admin_id,d.partner_id))
    or exists (
      select 1 from public.requests r
      where r.id::text=split_part(p_topic,':',3) and p_topic='collabio:request:'||r.id::text
        and public.collabio_read_request(r.id)
    )
  )
$$;

create or replace function public.collabio_chat_unread_total(p_reader uuid)
returns bigint language sql stable set search_path='' as $$
 select (
   select count(*) from public.request_comments c
   join public.requests r on r.id=c.request_id
   join public.partnerships p on p.id=r.partnership_id
   join public.profiles u on u.id=p_reader and u.account_status='active'
   left join public.partner_permissions access on access.partner_id=u.id
   left join public.chat_read_positions pos on pos.reader_id=p_reader and pos.kind='request' and pos.thread_id=r.id
   where c.author_id<>p_reader and c.deleted_at is null
     and ((u.role='admin' and not p.workspace_private) or (u.id in(p.user_a_id,p.user_b_id) and (u.role='admin' or access.view_requests is distinct from false)))
     and (pos.up_to_at is null or (c.created_at,c.id)>(pos.up_to_at,pos.up_to_id))
 ) + (
   select count(*) from public.direct_chat_messages m
   left join public.chat_read_positions pos on pos.reader_id=p_reader and pos.kind='direct'
     and pos.thread_id=case when m.admin_id=p_reader then m.partner_id else m.admin_id end
   where p_reader in(m.admin_id,m.partner_id) and m.author_id<>p_reader and m.deleted_at is null
     and (pos.up_to_at is null or (m.created_at,m.id)>(pos.up_to_at,pos.up_to_id))
 )
$$;

create or replace function public.request_chat_unread(p_reader uuid, p_requests uuid[])
returns table (thread_id uuid, unread bigint) language sql stable set search_path = public as $$
  select c.request_id, count(*)
  from public.request_comments c
  join public.requests r on r.id = c.request_id
  join public.partnerships p on p.id = r.partnership_id
  join public.profiles u on u.id = p_reader and u.account_status = 'active'
  left join public.partner_permissions access on access.partner_id = u.id
  left join public.chat_read_positions pos
    on pos.reader_id = u.id and pos.kind = 'request' and pos.thread_id = r.id
  where c.request_id = any(p_requests) and c.author_id <> u.id
    and ((u.role = 'admin' and not p.workspace_private) or (u.id in (p.user_a_id, p.user_b_id) and (u.role='admin' or coalesce(access.view_requests, true))))
    and (pos.up_to_at is null or (c.created_at, c.id) > (pos.up_to_at, pos.up_to_id))
  group by c.request_id;
$$;

create or replace function public.direct_chat_contacts(p_admin uuid)
returns table (id uuid, name text, latest_at timestamptz, unread bigint)
language sql stable set search_path = public as $$
  select p.id, p.full_name, newest.created_at, counts.unread
  from public.profiles p
  left join public.chat_read_positions pos
    on pos.reader_id = p_admin and pos.kind = 'direct' and pos.thread_id = p.id
  left join lateral (
    select m.created_at from public.direct_chat_messages m
    where m.admin_id = p_admin and m.partner_id = p.id
    order by m.created_at desc, m.id desc limit 1
  ) newest on true
  left join lateral (
    select count(*) as unread from public.direct_chat_messages m
    where m.admin_id = p_admin and m.partner_id = p.id and m.author_id = p.id
      and (pos.up_to_at is null or (m.created_at, m.id) > (pos.up_to_at, pos.up_to_id))
  ) counts on true
  where p.role = 'partner' and p.account_status = 'active' and p.deleted_at is null
    and (not p.private_directory or exists(select 1 from public.partnerships peer where
      (peer.user_a_id=p_admin and peer.user_b_id=p.id) or (peer.user_b_id=p_admin and peer.user_a_id=p.id)))
  order by newest.created_at desc nulls last, p.full_name, p.id;
$$;

create or replace function public.mark_request_seen(target_request uuid) returns void language plpgsql security definer set search_path=public as $$
declare r public.requests;
begin
  select * into r from public.requests where id=target_request for update;
  if not found then raise exception 'Request not found'; end if;
  if not public.collabio_read_request(r.id) or (auth.uid() is distinct from r.receiver_id and not public.is_admin()) then raise exception 'Not authorized'; end if;
  if r.import_key is not null or r.status::text = 'cancelled' then return; end if;
  if r.first_viewed_at is null then
    update public.requests set first_viewed_at=now(), status=case when status='new_request' then 'seen'::public.request_status else status end, last_updated_by=auth.uid() where id=target_request;
    insert into public.request_activity(request_id,partner_id,actor_id,action_type,new_value) values(target_request,r.partner_id,auth.uid(),'request_viewed',jsonb_build_object('first_viewed_at',now()));
    insert into public.notifications(recipient_id,actor_id,request_id,type,title,description) select r.sender_id,auth.uid(),target_request,'request_viewed','Request Viewed',full_name || ' opened request #' || r.partner_request_number || '.'
    from public.profiles where id = auth.uid();
  end if;
end; $$;

create or replace function public.collabio_queue_link_batch(p_owner uuid,p_partnership uuid,p_live_only boolean)
returns table(id uuid,queued integer) language plpgsql set search_path='' as $$
declare created public.link_checker_batches;
declare targets uuid[];
begin
  select coalesce(array_agg(h.request_id),array[]::uuid[]) into targets
  from public.request_link_health h
  join public.requests r on r.id=h.request_id
  join public.partnerships p on p.id=r.partnership_id
  join public.profiles viewer on viewer.id=p_owner and viewer.account_status='active' and viewer.deleted_at is null
  left join public.partner_permissions access on access.partner_id=viewer.id
  where not h.ignore_link_check
    and (p_partnership is null or p.id=p_partnership)
    and ((viewer.role='admin' and not p.workspace_private) or ((p_partnership is not null or viewer.role='admin') and p_owner in (p.user_a_id,p.user_b_id) and (viewer.role='admin' or access.view_requests is distinct from false)))
    and (p_live_only is false or r.status='live')
    and r.status in('new_request','seen','reviewing','accepted','in_progress','shared','waiting_for_partner','overdue','live')
    and (r.request_type<>'guest_post' or r.live_url is not null)
    and r.anchor_text is not null and r.target_link is not null;
  insert into public.link_checker_batches(owner_id,request_ids) values(p_owner,targets) returning * into created;
  update public.request_link_health set next_check_at=created.created_at where request_id=any(targets);
  return query select created.id,cardinality(targets);
end; $$;

-- Global legacy backups are available to admins. Keep all private pair data out of them.
create view public.collabio_legacy_backup_profiles as
  select id,full_name,email,company,role,account_status,created_at,updated_at from public.profiles where not private_directory;
create view public.collabio_legacy_backup_partnerships as
  select * from public.partnerships where not workspace_private;
create view public.collabio_legacy_backup_requests as
  select r.* from public.requests r join public.collabio_legacy_backup_partnerships p on p.id=r.partnership_id;
create view public.collabio_legacy_backup_deals as
  select d.* from public.deals d join public.collabio_legacy_backup_partnerships p on p.id=d.partnership_id;
create view public.collabio_legacy_backup_deal_quota_history as
  select h.* from public.deal_quota_history h join public.collabio_legacy_backup_deals d on d.id=h.deal_id;
create view public.collabio_legacy_backup_request_notes as
  select n.* from public.request_notes n join public.collabio_legacy_backup_requests r on r.id=n.request_id;
create view public.collabio_legacy_backup_request_comments as
  select c.* from public.request_comments c join public.collabio_legacy_backup_requests r on r.id=c.request_id;
create view public.collabio_legacy_backup_direct_chat_messages as
  select d.* from public.direct_chat_messages d join public.collabio_legacy_backup_profiles p on p.id=d.partner_id;
revoke all on public.collabio_legacy_backup_profiles from public, anon, authenticated;
grant select on public.collabio_legacy_backup_profiles to service_role;
revoke all on public.collabio_legacy_backup_partnerships from public, anon, authenticated;
grant select on public.collabio_legacy_backup_partnerships to service_role;
revoke all on public.collabio_legacy_backup_requests from public, anon, authenticated;
grant select on public.collabio_legacy_backup_requests to service_role;
revoke all on public.collabio_legacy_backup_deals from public, anon, authenticated;
grant select on public.collabio_legacy_backup_deals to service_role;
revoke all on public.collabio_legacy_backup_deal_quota_history from public, anon, authenticated;
grant select on public.collabio_legacy_backup_deal_quota_history to service_role;
revoke all on public.collabio_legacy_backup_request_notes from public, anon, authenticated;
grant select on public.collabio_legacy_backup_request_notes to service_role;
revoke all on public.collabio_legacy_backup_request_comments from public, anon, authenticated;
grant select on public.collabio_legacy_backup_request_comments to service_role;
revoke all on public.collabio_legacy_backup_direct_chat_messages from public, anon, authenticated;
grant select on public.collabio_legacy_backup_direct_chat_messages to service_role;

create policy collabio_private_profile_updates on public.profiles as restrictive for update to authenticated
  using(not private_directory) with check(not private_directory);
create policy collabio_private_permissions on public.partner_permissions as restrictive for all to authenticated
  using(partner_id=auth.uid() or exists(select 1 from public.profiles p where p.id=partner_id and not p.private_directory))
  with check(exists(select 1 from public.profiles p where p.id=partner_id and not p.private_directory));

commit;
