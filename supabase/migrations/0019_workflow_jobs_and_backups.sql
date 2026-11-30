begin;
alter table public.collabio_user_preferences
  add column quiet_start integer check(quiet_start between 0 and 23),
  add column quiet_end integer check(quiet_end between 0 and 23);

create table public.workflow_digest_runs (
  user_id uuid not null references public.profiles(id) on delete cascade,
  local_date date not null,
  state text not null default 'pending' check(state in ('pending','sent','empty')),
  leased_until timestamptz,
  primary key(user_id,local_date)
);
create table public.workflow_backups (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now(),
  emailed_at timestamptz
);
create index workflow_backup_created_idx on public.workflow_backups(created_at desc);
create table public.workflow_backup_runs (
  run_key text primary key,
  claimed_until timestamptz not null default now()+interval '8 minutes',
  completed_at timestamptz
);
create table public.error_events (
  fingerprint text not null,
  error_day date not null,
  route text not null,
  message text not null,
  stack_hash text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  count integer not null default 1,
  alerted_at timestamptz,
  primary key(fingerprint,error_day)
);
create index error_events_latest_idx on public.error_events(last_seen_at desc);
alter table public.workflow_digest_runs enable row level security;
alter table public.workflow_backups enable row level security;
alter table public.workflow_backup_runs enable row level security;
alter table public.error_events enable row level security;
revoke all on public.workflow_digest_runs,public.workflow_backups,public.workflow_backup_runs,public.error_events from anon,authenticated;
grant all on public.workflow_digest_runs,public.workflow_backups,public.workflow_backup_runs,public.error_events to service_role;
grant select on public.workflow_backups,public.error_events to authenticated;
create policy workflow_backups_admin on public.workflow_backups for select to authenticated using(public.is_admin());
create policy error_events_admin on public.error_events for select to authenticated using(public.is_admin());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('workflow-backups','workflow-backups',false,31457280,array['application/gzip'])
on conflict(id) do update set public=false,file_size_limit=31457280,allowed_mime_types=excluded.allowed_mime_types;

create function public.collabio_claim_digests(p_limit integer)
returns table(user_id uuid,local_date date,timezone text,email text,full_name text)
language sql set search_path='' as $$
  with eligible as (
    select u.id,u.email,u.full_name,zone.tz,local.time::date as today
    from public.profiles u left join public.collabio_user_preferences p on p.user_id=u.id
    cross join lateral (select coalesce((select name from pg_timezone_names where name=p.timezone),'Asia/Karachi') as tz) zone
    cross join lateral (select now() at time zone zone.tz as time) local
    cross join lateral (select extract(hour from local.time)::integer as hour) hour_now
    where u.account_status='active' and u.deleted_at is null and u.email is not null
      and coalesce(p.digest_enabled,true)
      and hour_now.hour>=coalesce(p.digest_hour,(select (value #>> '{}')::integer from public.app_settings where key='digest_default_hour'),9)
      and not coalesce(case when p.quiet_start<p.quiet_end then hour_now.hour>=p.quiet_start and hour_now.hour<p.quiet_end
        when p.quiet_start>p.quiet_end then hour_now.hour>=p.quiet_start or hour_now.hour<p.quiet_end else false end,false)
  ), leased as (
    insert into public.workflow_digest_runs as runs(user_id,local_date,leased_until)
    select e.id,e.today,now()+interval '20 minutes'
    from eligible e left join public.workflow_digest_runs existing on existing.user_id=e.id and existing.local_date=e.today
    where existing.user_id is null or (existing.state='pending' and existing.leased_until<=now())
    order by e.id limit least(greatest(p_limit,1),100)
    on conflict(user_id,local_date) do update set leased_until=excluded.leased_until
      where runs.state='pending' and runs.leased_until<=now()
    returning runs.user_id,runs.local_date
  )
  select l.user_id,l.local_date,e.tz,e.email,e.full_name from leased l
  join eligible e on e.id=l.user_id and e.today=l.local_date;
$$;

create function public.collabio_digest_summary(p_user uuid,p_day date,p_timezone text)
returns jsonb language sql stable set search_path='' as $$
 with allowed as (
   select r.* from public.requests r join public.partnerships p on p.id=r.partnership_id
   join public.profiles u on u.id=p_user and u.account_status='active'
   left join public.partner_permissions pp on pp.partner_id=u.id
   where u.id in (p.user_a_id,p.user_b_id)
     and (u.role='admin' or pp.view_requests is distinct from false)
 )
 select jsonb_build_object(
   'waiting',count(*) filter(where receiver_id=p_user and status in('new_request','seen','reviewing','accepted','in_progress','shared','waiting_for_partner')),
   'overdue',count(*) filter(where receiver_id=p_user and (status='overdue' or (first_viewed_at is null and deadline_at<now() and status in('new_request','seen','reviewing')))),
   'live',count(*) filter(where status='live' and live_at >= ((p_day-1)::timestamp at time zone p_timezone)),
   'unread',public.collabio_chat_unread_total(p_user),
   'partner',(select partnership_id from allowed where receiver_id=p_user and status not in ('rejected','cancelled','live','removed') order by updated_at desc limit 1)
 ) from allowed;
$$;

create function public.collabio_error_event(p_fingerprint text,p_day date,p_route text,p_message text,p_stack text)
returns void language sql set search_path='' as $$
  insert into public.error_events(fingerprint,error_day,route,message,stack_hash)
  values(p_fingerprint,p_day,p_route,p_message,p_stack)
  on conflict(fingerprint,error_day) do update set count=error_events.count+1,last_seen_at=now();
$$;

create function public.collabio_claim_backup(p_key text)
returns boolean language sql set search_path='' as $$
  with run as (
    insert into public.workflow_backup_runs as runs(run_key) values(p_key)
    on conflict(run_key) do update set claimed_until=excluded.claimed_until
    where runs.completed_at is null and runs.claimed_until<now()
    returning run_key
  ) select exists(select 1 from run);
$$;

revoke execute on function public.collabio_claim_digests(integer),public.collabio_digest_summary(uuid,date,text),
  public.collabio_error_event(text,date,text,text,text),public.collabio_claim_backup(text) from public,anon,authenticated;
grant execute on function public.collabio_claim_digests(integer),public.collabio_digest_summary(uuid,date,text),
  public.collabio_error_event(text,date,text,text,text),public.collabio_claim_backup(text) to service_role;
create function public.collabio_exchange_statement(p_pair uuid,p_month date,p_timezone text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('name',p.name,'side_a',a.full_name,'side_b',b.full_name,
    'a_sent',coalesce(monthly.a_sent,0),'b_sent',coalesce(monthly.b_sent,0),
    'a_live',coalesce(monthly.a_live,0),'b_live',coalesce(monthly.b_live,0),
    'a_due',coalesce(balance.side_a_due,0),'b_due',coalesce(balance.side_b_due,0),
    'a_total_live',coalesce(balance.side_a_given,0),'b_total_live',coalesce(balance.side_b_given,0))
  from public.partnerships p join public.profiles a on a.id=p.user_a_id join public.profiles b on b.id=p.user_b_id
  left join public.partnership_exchange_summary balance on balance.partnership_id=p.id
  left join lateral (
    select count(*) filter (where r.sender_id=p.user_a_id and r.created_at>=period.start_at and r.created_at<period.end_at
      and not r.import_date_unknown) as a_sent,
    count(*) filter (where r.sender_id=p.user_b_id and r.created_at>=period.start_at and r.created_at<period.end_at
      and not r.import_date_unknown) as b_sent,
    count(*) filter (where r.link_side='a' and r.live_at>=period.start_at and r.live_at<period.end_at) as a_live,
    count(*) filter (where r.link_side='b' and r.live_at>=period.start_at and r.live_at<period.end_at) as b_live
    from public.requests r cross join lateral (
      select p_month::timestamp at time zone p_timezone as start_at,
        (p_month+interval '1 month') at time zone p_timezone as end_at
    ) period where r.partnership_id=p.id and r.status<>'cancelled'
      and ((r.created_at>=period.start_at and r.created_at<period.end_at) or (r.live_at>=period.start_at and r.live_at<period.end_at))
  ) monthly on true where p.id=p_pair;
$$;
revoke execute on function public.collabio_exchange_statement(uuid,date,text) from public,anon,authenticated;
grant execute on function public.collabio_exchange_statement(uuid,date,text) to service_role;

create function public.collabio_request_choices(p_viewer uuid)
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
  where u.role='admin' or u.id in(p.user_a_id,p.user_b_id)
  order by coalesce(counts.newest,p.created_at) desc,p.id
$$;
revoke execute on function public.collabio_request_choices(uuid) from public,anon,authenticated;
grant execute on function public.collabio_request_choices(uuid) to service_role;

commit;
