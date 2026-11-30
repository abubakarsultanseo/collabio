begin;
grant update on public.direct_chat_messages,public.request_comments to service_role;
grant insert,update,delete on public.message_reactions,public.message_attachments to service_role;
alter table public.message_reactions add column active boolean not null default true;
alter table public.request_comments add column read_at timestamptz;
alter table public.direct_chat_messages add column read_at timestamptz;

create table public.collabio_user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  timezone text not null default 'Asia/Karachi',
  hide_last_seen boolean not null default false,
  chat_sound boolean not null default false,
  browser_notifications boolean not null default false,
  digest_enabled boolean not null default true,
  digest_hour integer check(digest_hour between 0 and 23),
  email_link_alerts boolean not null default true
);
alter table public.collabio_user_preferences enable row level security;
revoke all on public.collabio_user_preferences from anon,authenticated;
grant select on public.collabio_user_preferences to authenticated;
grant all on public.collabio_user_preferences to service_role;
create policy collabio_preference_read on public.collabio_user_preferences for select to authenticated using(user_id=auth.uid());

create table public.collabio_chat_presence (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
alter table public.collabio_chat_presence enable row level security;
revoke all on public.collabio_chat_presence from anon,authenticated;
grant all on public.collabio_chat_presence to service_role;

create table public.collabio_direct_topics (
  admin_id uuid not null references public.profiles(id) on delete cascade,
  partner_id uuid not null references public.profiles(id) on delete cascade,
  topic text generated always as ('collabio:direct:'||admin_id::text||':'||partner_id::text) stored,
  primary key(admin_id,partner_id), unique(topic)
);
alter table public.collabio_direct_topics enable row level security;
revoke all on public.collabio_direct_topics from anon,authenticated;
grant all on public.collabio_direct_topics to service_role;
insert into public.collabio_direct_topics(admin_id,partner_id)
select distinct admin_id,partner_id from public.direct_chat_messages on conflict do nothing;

create function public.collabio_chat_topic_access(p_topic text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.is_active_user() and (
    p_topic='collabio-changes-'||auth.uid()::text or exists (select 1 from public.collabio_direct_topics d
      where d.topic=p_topic and auth.uid() in (d.admin_id,d.partner_id))
    or exists (
      select 1 from public.requests r
      join public.partnerships p on p.id=r.partnership_id
      left join public.partner_permissions q on q.partner_id=auth.uid()
      where r.id::text=split_part(p_topic,':',3) and p_topic='collabio:request:'||r.id::text
        and (public.is_admin() or (auth.uid() in (p.user_a_id,p.user_b_id) and q.view_requests is distinct from false))
    )
  )
$$;
revoke execute on function public.collabio_chat_topic_access(text) from public,anon;
grant execute on function public.collabio_chat_topic_access(text) to authenticated;
create function public.collabio_share_presence()
returns boolean language sql stable security definer set search_path='' as $$
  select not coalesce((select hide_last_seen from public.collabio_user_preferences where user_id=auth.uid()),false);
$$;
revoke execute on function public.collabio_share_presence() from public,anon;
grant execute on function public.collabio_share_presence() to authenticated;
create policy collabio_private_chat_receive on realtime.messages for select to authenticated
using((extension='broadcast' or (extension='presence' and public.collabio_share_presence())) and public.collabio_chat_topic_access((select realtime.topic())));
create policy collabio_private_chat_send on realtime.messages for insert to authenticated
with check((extension='broadcast' or (extension='presence' and public.collabio_share_presence())) and public.collabio_chat_topic_access((select realtime.topic())));

drop policy if exists direct_chat_messages_participant_read on public.direct_chat_messages;
create policy direct_chat_messages_participant_read on public.direct_chat_messages for select to authenticated
using(public.is_active_user() and auth.uid() in(admin_id,partner_id));

drop policy if exists chat_attachments_participant_read on storage.objects;
-- Downloads are issued by the authorization endpoint from verified attachment metadata.
drop policy if exists message_attachments_participant_read on public.message_attachments;
create policy message_attachments_participant_read on public.message_attachments for select to authenticated
using (
  (message_kind='request' and exists(select 1 from public.request_comments c
    join public.requests r on r.id=c.request_id where c.id=message_id and c.request_id=thread_id and c.deleted_at is null))
  or (message_kind='direct' and exists(select 1 from public.direct_chat_messages m
    where m.id=message_id and m.partner_id=thread_id and m.deleted_at is null))
);
drop policy if exists message_reactions_participant_read on public.message_reactions;
create policy message_reactions_participant_read on public.message_reactions for select to authenticated
using (
  (message_kind='request' and exists(select 1 from public.request_comments c
    join public.requests r on r.id=c.request_id where c.id=message_id))
  or (message_kind='direct' and exists(select 1 from public.direct_chat_messages d where d.id=message_id))
);

create table public.collabio_chat_uploads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  thread_key text not null,
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check(size_bytes between 1 and 10485760),
  expires_at timestamptz not null default now()+interval '30 minutes',
  message_id uuid
);
create index collabio_chat_upload_expiry on public.collabio_chat_uploads(expires_at) where message_id is null;
alter table public.collabio_chat_uploads enable row level security;
revoke all on public.collabio_chat_uploads from anon, authenticated;
grant all on public.collabio_chat_uploads to service_role;

create function public.collabio_save_chat(
  p_id uuid,p_author uuid,p_kind text,p_request uuid,p_admin uuid,p_partner uuid,
  p_body text,p_reply uuid,p_upload uuid
) returns jsonb language plpgsql set search_path='' as $$
declare u public.collabio_chat_uploads%rowtype;
declare saved public.request_comments%rowtype;
declare direct public.direct_chat_messages%rowtype;
declare expected_thread text;
begin
  expected_thread := case when p_kind='request' then 'request/'||p_request::text
    else 'direct/'||p_admin::text||'/'||p_partner::text end;
  if p_upload is not null then
    select * into u from public.collabio_chat_uploads
    where id=p_upload and owner_id=p_author and collabio_chat_uploads.thread_key=expected_thread for update;
    if not found or (u.message_id is null and u.expires_at<=now()) or
      (u.message_id is not null and u.message_id<>p_id) then raise exception 'Upload unavailable'; end if;
  end if;
  if p_kind='request' then
    if p_reply is not null and not exists (select 1 from public.request_comments where id=p_reply and request_id=p_request)
      then raise exception 'Reply unavailable'; end if;
    select * into saved from public.add_request_chat_message(p_request,p_id,p_author,p_body);
    if p_reply is not null and saved.reply_to_id is null then
      update public.request_comments set reply_to_id=p_reply where id=saved.id returning * into saved;
    end if;
  elsif p_kind='direct' then
    if p_reply is not null and not exists (select 1 from public.direct_chat_messages
      where id=p_reply and admin_id=p_admin and partner_id=p_partner) then raise exception 'Reply unavailable'; end if;
    insert into public.direct_chat_messages(id,admin_id,partner_id,author_id,body,reply_to_id)
      values(p_id,p_admin,p_partner,p_author,p_body,p_reply) on conflict(id) do nothing returning * into direct;
    if not found then select * into strict direct from public.direct_chat_messages
      where id=p_id and admin_id=p_admin and partner_id=p_partner and author_id=p_author and body=p_body; end if;
  else raise exception 'Invalid conversation'; end if;
  if p_upload is not null and u.message_id is null then
    insert into public.message_attachments(message_id,message_kind,thread_id,storage_path,original_name,mime_type,size_bytes)
    values(p_id,p_kind,coalesce(p_request,p_partner),u.storage_path,u.original_name,u.mime_type,u.size_bytes);
    update public.collabio_chat_uploads set message_id=p_id where id=p_upload;
  end if;
  return case when p_kind='request' then to_jsonb(saved) else to_jsonb(direct) end;
end; $$;
revoke execute on function public.collabio_save_chat(uuid,uuid,text,uuid,uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.collabio_save_chat(uuid,uuid,text,uuid,uuid,uuid,text,uuid,uuid) to service_role;

create function public.collabio_chat_unread_total(p_reader uuid)
returns bigint language sql stable set search_path='' as $$
 select (
   select count(*) from public.request_comments c
   join public.requests r on r.id=c.request_id
   join public.partnerships p on p.id=r.partnership_id
   join public.profiles u on u.id=p_reader and u.account_status='active'
   left join public.partner_permissions access on access.partner_id=u.id
   left join public.chat_read_positions pos on pos.reader_id=p_reader and pos.kind='request' and pos.thread_id=r.id
   where c.author_id<>p_reader and c.deleted_at is null
     and (u.role='admin' or (u.id in(p.user_a_id,p.user_b_id) and access.view_requests is distinct from false))
     and (pos.up_to_at is null or (c.created_at,c.id)>(pos.up_to_at,pos.up_to_id))
 ) + (
   select count(*) from public.direct_chat_messages m
   left join public.chat_read_positions pos on pos.reader_id=p_reader and pos.kind='direct'
     and pos.thread_id=case when m.admin_id=p_reader then m.partner_id else m.admin_id end
   where p_reader in(m.admin_id,m.partner_id) and m.author_id<>p_reader and m.deleted_at is null
     and (pos.up_to_at is null or (m.created_at,m.id)>(pos.up_to_at,pos.up_to_id))
 )
$$;
revoke execute on function public.collabio_chat_unread_total(uuid) from public,anon,authenticated;
grant execute on function public.collabio_chat_unread_total(uuid) to service_role;

do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; when undefined_object then null;
end $$;
create function public.collabio_chat_heartbeat(p_user uuid)
returns void language sql set search_path='' as $$
  insert into public.collabio_chat_presence(user_id,last_seen_at) values(p_user,now())
  on conflict(user_id) do update set last_seen_at=excluded.last_seen_at
  where collabio_chat_presence.last_seen_at<now()-interval '40 seconds';
$$;
revoke execute on function public.collabio_chat_heartbeat(uuid) from public,anon,authenticated;
grant execute on function public.collabio_chat_heartbeat(uuid) to service_role;
commit;
