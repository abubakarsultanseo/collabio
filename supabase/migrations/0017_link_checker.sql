begin;
create table public.request_link_health (
  request_id uuid primary key references public.requests(id) on delete cascade,
  link_status text not null default 'never_checked' check(link_status in (
    'never_checked','verified','verified_anchor_changed','verified_nofollow','not_found',
    'page_gone','redirected','unverifiable','skipped')),
  last_checked_at timestamptz,
  next_check_at timestamptz not null default now(),
  claim_id uuid,
  claim_until timestamptz,
  consecutive_not_found integer not null default 0,
  first_not_found_at timestamptz,
  counted_not_found_at timestamptz,
  first_verified_at timestamptz,
  last_verified_at timestamptz,
  removed_at timestamptz,
  removal_alerted_at timestamptz,
  last_reminder_at timestamptz,
  failures integer not null default 0,
  rel_value text,
  final_url text,
  noindex boolean not null default false,
  canonical_url text,
  ignore_link_check boolean not null default false,
  auto_detected_live boolean not null default false,
  auto_detected_at timestamptz,
  previous_status_before_auto public.request_status,
  auto_status_revision bigint
);
create index link_health_due_idx on public.request_link_health(next_check_at) where not ignore_link_check;
create table public.link_checks (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  checked_at timestamptz not null default now(),
  trigger text not null check(trigger in ('scheduled','manual')),
  result text not null,
  http_status integer,
  final_url text,
  rel text,
  found_anchor_text text,
  response_ms integer,
  error_code text,
  checked_by uuid references public.profiles(id) on delete set null
);
create index link_checks_request_time_idx on public.link_checks(request_id,checked_at desc);
create table public.link_checker_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  checked_count integer not null default 0,
  error_count integer not null default 0
);
create index link_checker_runs_started_idx on public.link_checker_runs(started_at desc);
create table public.link_checker_email_outbox (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null,
  event_time timestamptz not null,
  title text not null,
  message text not null,
  sent_at timestamptz,
  leased_until timestamptz,
  unique(request_id,recipient_id,event_type,event_time)
);
create index link_checker_pending_email_idx on public.link_checker_email_outbox(event_time) where sent_at is null;
alter table public.request_link_health enable row level security;
alter table public.link_checks enable row level security;
alter table public.link_checker_runs enable row level security;
alter table public.link_checker_email_outbox enable row level security;
revoke all on public.request_link_health, public.link_checks, public.link_checker_runs,
  public.link_checker_email_outbox from anon, authenticated;
grant select on public.request_link_health, public.link_checks, public.link_checker_runs to authenticated;
grant all on public.request_link_health, public.link_checks, public.link_checker_runs,
  public.link_checker_email_outbox to service_role;
create policy link_health_request_read on public.request_link_health for select to authenticated
using (exists (select 1 from public.requests r where r.id=request_id));
create policy link_checks_request_read on public.link_checks for select to authenticated
using (exists (select 1 from public.requests r where r.id=request_id));
create policy link_checker_runs_admin_read on public.link_checker_runs for select to authenticated using (public.is_admin());

insert into public.request_link_health(request_id) select id from public.requests on conflict do nothing;
create function public.collabio_queue_link_health() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into public.request_link_health(request_id) values(new.id) on conflict do nothing;
  elsif (new.placement_page_url,new.live_url,new.target_link,new.anchor_text)
    is distinct from (old.placement_page_url,old.live_url,old.target_link,old.anchor_text) then
    update public.request_link_health set next_check_at=now(), link_status='never_checked',
      consecutive_not_found=0, first_not_found_at=null, counted_not_found_at=null, removed_at=null,
      removal_alerted_at=null,last_reminder_at=null,failures=0,final_url=null,rel_value=null,
      noindex=false,canonical_url=null,first_verified_at=null,last_verified_at=null,
      auto_detected_live=false,auto_detected_at=null,previous_status_before_auto=null,auto_status_revision=null,
      claim_id=null,claim_until=null where request_id=new.id;
  elsif new.status is distinct from old.status then
    update public.request_link_health set next_check_at=now(),auto_detected_live=false,
      auto_detected_at=null,previous_status_before_auto=null,auto_status_revision=null
    where request_id=new.id and claim_id is null;
  end if;
  return new;
end;
$$;
create trigger requests_queue_link_health after insert or update of placement_page_url,live_url,target_link,anchor_text,status
on public.requests for each row execute function public.collabio_queue_link_health();

create function public.collabio_claim_link_checks(p_claim uuid,p_size integer,p_request uuid default null)
returns table(item jsonb,health jsonb) language sql set search_path='' as $$
  with candidates as (
    select h.request_id from public.request_link_health h join public.requests r on r.id=h.request_id
    where (h.claim_until is null or h.claim_until<=now())
      and (case when p_request is null then not h.ignore_link_check and h.next_check_at<=now()
        and r.status in ('new_request','seen','reviewing','accepted','in_progress','shared','waiting_for_partner','overdue','live')
        and (r.request_type<>'guest_post' or r.live_url is not null)
        and r.anchor_text is not null and r.target_link is not null
      else r.id=p_request end)
    order by (r.status='live'),h.next_check_at
    limit greatest(1,least(p_size,30)) for update of h skip locked
  ), claimed as (
    update public.request_link_health h set claim_id=p_claim,claim_until=now()+interval '2 minutes'
    from candidates where h.request_id=candidates.request_id returning h.*
  )
  select jsonb_build_object(
    'id',r.id,'status',r.status,'updated_at',r.updated_at,'sender_id',r.sender_id,
    'receiver_id',r.receiver_id,'partner_id',r.partner_id,'request_type',r.request_type,
    'placement_page_url',r.placement_page_url,'live_url',r.live_url,
    'anchor_text',r.anchor_text,'target_link',r.target_link,
    'request_code',r.partner_request_number,'live_at',r.live_at),to_jsonb(c)
  from claimed c join public.requests r on r.id=c.request_id;
$$;

create function public.collabio_finish_link_check(
  p_request uuid,p_claim uuid,p_revision timestamptz,p_health jsonb,p_check jsonb,
  p_event text,p_title text,p_message text,p_actor uuid,p_auto boolean,p_undo boolean default false
) returns boolean language plpgsql set search_path='' as $$
declare r public.requests%rowtype;
declare h public.request_link_health%rowtype;
declare n public.request_link_health%rowtype;
declare result_time timestamptz;
declare recipient uuid;
declare actor uuid;
declare enabled boolean;
begin
  select * into r from public.requests where id=p_request for update;
  if not found then return false; end if;
  select * into h from public.request_link_health where request_id=p_request for update;
  if not found or h.claim_id is distinct from p_claim then return false; end if;
  if r.updated_at is distinct from p_revision then
    update public.request_link_health set claim_id=null,claim_until=null,next_check_at=now() where request_id=p_request;
    return false;
  end if;
  select coalesce((select value->>'alerts' from public.app_settings where key='link_checker'),'false')='true' into enabled;
  actor := coalesce(p_actor,r.receiver_id);
  n := jsonb_populate_record(h,p_health);
  result_time := coalesce(n.last_checked_at,now());
  if p_auto and enabled and r.status in ('accepted','in_progress','shared','waiting_for_partner') then
    perform set_config('collabio.status_source','link_checker',true);
    update public.requests set status='live',last_updated_by=actor,rejection_reason=null,
      first_viewed_at=coalesce(first_viewed_at,now()) where id=r.id;
    n.auto_detected_live := true;
    n.auto_detected_at := now();
    n.previous_status_before_auto := r.status;
    n.auto_status_revision := r.status_revision+1;
    p_event := 'link_auto_live';
    p_title := 'Link detected live';
    perform set_config('collabio.status_source','',true);
  elsif p_auto then
    p_event := null;
  end if;
  if p_undo then
    if r.status<>'live' or h.auto_status_revision is distinct from r.status_revision or
      h.previous_status_before_auto is null then
      update public.request_link_health set claim_id=null,claim_until=null where request_id=p_request;
      return false;
    end if;
    perform set_config('collabio.status_source','link_checker_undo',true);
    update public.requests set status=h.previous_status_before_auto,last_updated_by=actor,rejection_reason=null where id=r.id;
    n.auto_detected_live := false;
    n.auto_detected_at := null;
    n.previous_status_before_auto := null;
    n.auto_status_revision := null;
    perform set_config('collabio.status_source','',true);
  end if;
  if p_event is not null and enabled then
    if p_event='link_removed' then n.removal_alerted_at := result_time; end if;
    if p_event='link_reminder' then n.last_reminder_at := result_time; end if;
    for recipient in select distinct value from unnest(array[r.sender_id,r.receiver_id]) value
    loop
      insert into public.link_checker_email_outbox(request_id,recipient_id,event_type,event_time,title,message)
      values(r.id,recipient,p_event,result_time,p_title,p_message) on conflict do nothing;
      if found then
        insert into public.notifications(recipient_id,request_id,type,title,description)
        values(recipient,r.id,p_event,p_title,p_message);
      end if;
    end loop;
  end if;
  update public.request_link_health set link_status=n.link_status,last_checked_at=n.last_checked_at,
    next_check_at=n.next_check_at,claim_id=null,claim_until=null,
    consecutive_not_found=n.consecutive_not_found,first_not_found_at=n.first_not_found_at,
    counted_not_found_at=n.counted_not_found_at,first_verified_at=n.first_verified_at,last_verified_at=n.last_verified_at,
    removed_at=n.removed_at,removal_alerted_at=n.removal_alerted_at,last_reminder_at=n.last_reminder_at,
    rel_value=n.rel_value,final_url=n.final_url,noindex=n.noindex,canonical_url=n.canonical_url,
    failures=n.failures,ignore_link_check=n.ignore_link_check,auto_detected_live=n.auto_detected_live,
    auto_detected_at=n.auto_detected_at,previous_status_before_auto=n.previous_status_before_auto,
    auto_status_revision=n.auto_status_revision where request_id=r.id;
  if p_check is not null then
    insert into public.link_checks(request_id,checked_at,trigger,result,http_status,final_url,rel,found_anchor_text,response_ms,error_code,checked_by)
    values(r.id,result_time,p_check->>'trigger',p_check->>'result',(p_check->>'httpStatus')::int,
      p_check->>'finalUrl',p_check->>'rel',p_check->>'anchor',(p_check->>'responseMs')::int,p_check->>'error',
      case when p_check->>'trigger'='manual' then p_actor end);
    delete from public.link_checks where id in (
      select id from public.link_checks where request_id=r.id order by checked_at desc,id desc offset 50
    );
  end if;
  return true;
end;
$$;
create function public.collabio_claim_link_emails(p_size integer)
returns setof public.link_checker_email_outbox language sql set search_path='' as $$
  with queued as (
    select id from public.link_checker_email_outbox where sent_at is null
      and (leased_until is null or leased_until<=now())
    order by event_time limit greatest(1,least(p_size,30)) for update skip locked
  )
  update public.link_checker_email_outbox o set leased_until=now()+interval '10 minutes'
  from queued where o.id=queued.id returning o.*;
$$;

revoke execute on function public.collabio_claim_link_checks(uuid,integer,uuid),
 public.collabio_finish_link_check(uuid,uuid,timestamptz,jsonb,jsonb,text,text,text,uuid,boolean,boolean),
 public.collabio_claim_link_emails(integer) from public,anon,authenticated;
grant execute on function public.collabio_claim_link_checks(uuid,integer,uuid),
 public.collabio_finish_link_check(uuid,uuid,timestamptz,jsonb,jsonb,text,text,text,uuid,boolean,boolean),
 public.collabio_claim_link_emails(integer) to service_role;

create table public.link_checker_domain_leases (
  domain text primary key check (length(domain) between 1 and 253),
  lease_id uuid not null,
  expires_at timestamptz not null
);
alter table public.link_checker_domain_leases enable row level security;
revoke all on public.link_checker_domain_leases from anon,authenticated;
grant all on public.link_checker_domain_leases to service_role;
create function public.collabio_claim_link_domain(p_domain text,p_lease uuid)
returns boolean language sql set search_path='' as $$
  with claimed as (
    insert into public.link_checker_domain_leases as current(domain,lease_id,expires_at)
    values(p_domain,p_lease,clock_timestamp()+interval '15 seconds')
    on conflict(domain) do update set lease_id=excluded.lease_id,expires_at=excluded.expires_at
    where current.expires_at<=clock_timestamp()
    returning domain
  ) select exists(select 1 from claimed);
$$;
revoke execute on function public.collabio_claim_link_domain(text,uuid) from public,anon,authenticated;
grant execute on function public.collabio_claim_link_domain(text,uuid) to service_role;

create table public.link_checker_batches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  request_ids uuid[] not null
);
alter table public.link_checker_batches enable row level security;
revoke all on public.link_checker_batches from anon,authenticated;
grant all on public.link_checker_batches to service_role;

create function public.collabio_queue_link_batch(p_owner uuid,p_partnership uuid,p_live_only boolean)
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
    and (viewer.role='admin' or (p_partnership is not null and p_owner in (p.user_a_id,p.user_b_id) and access.view_requests is distinct from false))
    and (p_live_only is false or r.status='live')
    and r.status in('new_request','seen','reviewing','accepted','in_progress','shared','waiting_for_partner','overdue','live')
    and (r.request_type<>'guest_post' or r.live_url is not null)
    and r.anchor_text is not null and r.target_link is not null;
  insert into public.link_checker_batches(owner_id,request_ids) values(p_owner,targets) returning * into created;
  update public.request_link_health set next_check_at=created.created_at where request_id=any(targets);
  return query select created.id,cardinality(targets);
end; $$;
create function public.collabio_link_batch_progress(p_batch uuid,p_viewer uuid)
returns table(queued integer,checked bigint) language sql stable set search_path='' as $$
  select cardinality(b.request_ids),count(*) filter (where h.last_checked_at>=b.created_at)
  from public.link_checker_batches b left join public.request_link_health h on h.request_id=any(b.request_ids)
  where b.id=p_batch and b.owner_id=p_viewer group by b.id;
$$;
revoke execute on function public.collabio_queue_link_batch(uuid,uuid,boolean),
 public.collabio_link_batch_progress(uuid,uuid) from public,anon,authenticated;
grant execute on function public.collabio_queue_link_batch(uuid,uuid,boolean),
 public.collabio_link_batch_progress(uuid,uuid) to service_role;

commit;
