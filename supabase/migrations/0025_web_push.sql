begin;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscription_owner_idx on public.push_subscriptions(user_id);
create table public.push_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  new_request boolean not null default true,
  status_change boolean not null default true,
  chat_message boolean not null default true,
  quiet_start time,
  quiet_end time,
  check ((quiet_start is null) = (quiet_end is null))
);
create table public.push_outbox (
  source text primary key,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event text not null check(event in ('new_request','status_change','chat_message')),
  path text not null,
  created_at timestamptz not null default now(),
  touched_at timestamptz,
  attempts integer not null default 0
);
create index push_outbox_claim_idx on public.push_outbox(recipient_id,created_at);

alter table public.push_subscriptions enable row level security;
alter table public.push_preferences enable row level security;
alter table public.push_outbox enable row level security;
revoke all on public.push_subscriptions,public.push_preferences,public.push_outbox from public,anon,authenticated;
grant all on public.push_subscriptions,public.push_preferences,public.push_outbox to service_role;
grant select,delete on public.push_subscriptions to authenticated;
create policy push_subscription_owner on public.push_subscriptions for select to authenticated using (user_id=auth.uid() and public.is_active_user());
create policy push_subscription_delete_owner on public.push_subscriptions for delete to authenticated using (user_id=auth.uid() and public.is_active_user());

create function public.collabio_queue_notification_push()
returns trigger language plpgsql security definer set search_path='' as $$
declare r public.requests;
declare event_name text;
declare view_name text;
begin
  if new.type not in ('new_request_received','request_status_changed') or new.request_id is null or new.recipient_id=new.actor_id
     or not exists(select 1 from public.push_subscriptions where user_id=new.recipient_id) then return new; end if;
  select * into r from public.requests where id=new.request_id;
  if not found or new.recipient_id not in (r.sender_id,r.receiver_id) then return new; end if;
  event_name := case when new.type='new_request_received' and new.recipient_id=r.receiver_id then 'new_request'
    when new.type='request_status_changed' and new.recipient_id=r.sender_id then 'status_change' else null end;
  if event_name is null then return new; end if;
  view_name := case when r.sender_id=new.recipient_id then 'sent' else 'received' end;
  insert into public.push_outbox(source,recipient_id,event,path)
    values('notice:'||new.id,new.recipient_id,event_name,'/requests?partner='||r.partnership_id||'&view='||view_name||'&request='||r.id)
    on conflict do nothing;
  return new;
end;
$$;

create function public.collabio_queue_chat_push()
returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid;
declare r public.requests;
declare destination text := '/messages';
begin
  if tg_table_name='direct_chat_messages' then
    recipient := case when new.author_id=new.admin_id then new.partner_id else new.admin_id end;
    if recipient=new.admin_id then destination := '/messages?contact='||new.partner_id; end if;
  else
    select * into r from public.requests where id=new.request_id;
    if not found or new.author_id not in (r.sender_id,r.receiver_id) then return new; end if;
    recipient := case when new.author_id=r.sender_id then r.receiver_id else r.sender_id end;
    destination := '/messages?request='||r.id;
  end if;
  if recipient is distinct from new.author_id and exists(select 1 from public.push_subscriptions where user_id=recipient) then
    insert into public.push_outbox(source,recipient_id,event,path)
      values(tg_table_name||':'||new.id,recipient,'chat_message',destination) on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger notifications_queue_push after insert on public.notifications for each row execute function public.collabio_queue_notification_push();
create trigger request_comments_queue_push after insert on public.request_comments for each row execute function public.collabio_queue_chat_push();
create trigger direct_chat_queue_push after insert on public.direct_chat_messages for each row execute function public.collabio_queue_chat_push();

create function public.collabio_claim_push(p_source text)
returns setof public.push_outbox language sql set search_path='' as $$
  with candidates as (
    select source from public.push_outbox
    where (p_source is null or source=p_source) and created_at > now()-interval '1 hour'
      and attempts < 3 and (touched_at is null or touched_at < now()-interval '1 minute')
    order by created_at limit 8 for update skip locked
  )
  update public.push_outbox o set touched_at=now(),attempts=o.attempts+1
    from candidates c where o.source=c.source returning o.*
$$;
revoke all on function public.collabio_queue_notification_push(),public.collabio_queue_chat_push(),public.collabio_claim_push(text) from public,anon,authenticated;
grant execute on function public.collabio_claim_push(text) to service_role;

commit;
