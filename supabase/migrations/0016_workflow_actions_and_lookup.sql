begin;

alter table public.requests add column status_revision bigint not null default 0;
create function public.collabio_status_revision() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.status_revision := old.status_revision + 1;
  else
    new.status_revision := old.status_revision;
  end if;
  return new;
end;
$$;
create trigger requests_status_revision before update on public.requests
for each row execute function public.collabio_status_revision();

create table public.request_email_actions (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  request_id uuid not null references public.requests(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  action public.request_status not null,
  revision bigint not null,
  expires_at timestamptz not null,
  used_at timestamptz
);
create index request_email_actions_expiry_idx on public.request_email_actions(expires_at);
create index request_email_actions_request_idx on public.request_email_actions(request_id);
alter table public.request_email_actions enable row level security;
revoke all on public.request_email_actions from anon, authenticated;
grant all on public.request_email_actions to service_role;

create function public.collabio_email_action_options(
  p_request uuid, p_recipient uuid
) returns setof public.request_status language sql stable set search_path = '' as $$
  select action::public.request_status
  from public.requests q
  join public.profiles p on p.id = p_recipient and p.account_status = 'active' and p.deleted_at is null
  join public.partnerships s on s.id = q.partnership_id
  left join public.partner_permissions pp on pp.partner_id = p.id
  cross join lateral unnest(case q.status::text
    when 'new_request' then array['seen','reviewing','accepted','rejected']
    when 'seen' then array['reviewing','accepted','rejected']
    when 'reviewing' then array['accepted','rejected']
    when 'overdue' then array['reviewing','accepted','rejected']
    when 'accepted' then array['live','rejected']
    when 'in_progress' then array['live','rejected']
    when 'shared' then array['live','rejected']
    else array[]::text[] end) action
  where q.id = p_request and q.receiver_id = p_recipient
    and (p.role = 'admin' or (
      p_recipient in (s.user_a_id, s.user_b_id)
      and pp.view_requests is distinct from false and pp.update_request_status is true))
    and coalesce((select value from public.app_settings where key='email_actions_enabled'), 'true'::jsonb) = 'true'::jsonb
$$;

create function public.collabio_use_email_action(p_hash text, p_reason text, p_live_url text)
returns uuid language plpgsql set search_path = '' as $$
declare token public.request_email_actions%rowtype;
declare item public.requests%rowtype;
begin
  select * into token from public.request_email_actions where token_hash = p_hash for update;
  if not found or token.used_at is not null or token.expires_at <= now() then return null; end if;
  select * into item from public.requests where id=token.request_id for update;
  if not found or item.status_revision <> token.revision or not exists (
    select 1 from public.collabio_email_action_options(token.request_id, token.recipient_id) as options(action)
    where options.action=token.action
  ) then return null; end if;
  if (token.action = 'rejected' and (p_reason is null or length(trim(p_reason)) not between 1 and 2000))
    or (token.action = 'live' and item.request_type = 'guest_post'
        and coalesce(p_live_url,item.live_url,'') !~* '^https?://') then return null; end if;
  perform set_config('collabio.status_source','email',true);
  update public.requests set status=token.action, last_updated_by=token.recipient_id,
    rejection_reason=case when token.action='rejected' then trim(p_reason) end,
    first_viewed_at=coalesce(first_viewed_at,now()),
    live_url=case when token.action='live' and item.request_type='guest_post'
      then coalesce(p_live_url, item.live_url) else item.live_url end
  where id=item.id;
  update public.request_email_actions set used_at=now() where token_hash=p_hash;
  perform set_config('collabio.status_source','',true);
  return item.id;
end;
$$;

revoke execute on function public.collabio_email_action_options(uuid,uuid),
  public.collabio_use_email_action(text,text,text) from public, anon, authenticated;
grant execute on function public.collabio_email_action_options(uuid,uuid),
  public.collabio_use_email_action(text,text,text) to service_role;

create table public.workflow_rate_windows (
  key text primary key,
  expires_at timestamptz not null,
  hits integer not null
);
alter table public.workflow_rate_windows enable row level security;
revoke all on public.workflow_rate_windows from anon, authenticated;
grant all on public.workflow_rate_windows to service_role;
create function public.collabio_rate_limit(p_key text,p_seconds integer,p_limit integer)
returns boolean language sql set search_path = '' as $$
  insert into public.workflow_rate_windows(key,expires_at,hits) values(p_key,now()+make_interval(secs=>p_seconds),1)
  on conflict(key) do update set
    hits=case when workflow_rate_windows.expires_at<=now() then 1 else least(workflow_rate_windows.hits+1,p_limit+1) end,
    expires_at=case when workflow_rate_windows.expires_at<=now()
      then excluded.expires_at else workflow_rate_windows.expires_at end
  returning hits <= p_limit;
$$;
revoke execute on function public.collabio_rate_limit(text,integer,integer) from public, anon, authenticated;
grant execute on function public.collabio_rate_limit(text,integer,integer) to service_role;

create function public.collabio_url_key(input text) returns text
language sql immutable set search_path = '' as $$
  with parts as (
    select regexp_match(split_part(trim(input),'#',1),'^https?://([^/?]+)([^?]*)(?:\?(.*))?$','i') as matches
  ), params as (
    select matches,
      (select string_agg(param,'&' order by n) from unnest(string_to_array(matches[3],'&'))
        with ordinality q(param,n) where param <> '' and param !~* '^(utm_[^=]*|fbclid|gclid)(=|$)') as query
    from parts
  )
  select case when matches is not null then regexp_replace(lower(matches[1]),'^www\.','')
    || regexp_replace(matches[2],'/+$','') || coalesce('?'||query,'') end from params;
$$;
create function public.collabio_url_host(input text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower((regexp_match(trim(input),'^https?://([^/:?#]+)','i'))[1]),'^www\.','');
$$;

alter table public.requests
  add column placement_key text generated always as (public.collabio_url_key(placement_page_url)) stored,
  add column target_key text generated always as (public.collabio_url_key(target_link)) stored,
  add column anchor_key text generated always as (lower(regexp_replace(trim(anchor_text),'[[:space:]]+',' ','g'))) stored,
  add column placement_host text generated always as (public.collabio_url_host(placement_page_url)) stored,
  add column target_host text generated always as (public.collabio_url_host(target_link)) stored,
  add column live_host text generated always as (public.collabio_url_host(live_url)) stored;
create index requests_placement_key_idx on public.requests(placement_key);
create index requests_target_anchor_key_idx on public.requests(target_key,anchor_key);
create index requests_placement_host_idx on public.requests(placement_host);
create index requests_live_host_idx on public.requests(live_host);
create index requests_target_host_idx on public.requests(target_host);
create index requests_partnership_activity_idx on public.requests(partnership_id,updated_at desc);

create function public.collabio_request_duplicates(p_page text,p_anchor text,p_target text)
returns table(id uuid, request_number bigint, partnership_id uuid, status public.request_status, created_at timestamptz)
language sql stable set search_path = '' as $$
 select q.id,q.partner_request_number::bigint,q.partnership_id,q.status,q.created_at
 from public.requests q
 where (q.placement_key=public.collabio_url_key(p_page) or
   (q.target_key=public.collabio_url_key(p_target) and
   q.anchor_key=lower(regexp_replace(trim(p_anchor),'[[:space:]]+',' ','g'))))
 order by q.created_at desc limit 8;
$$;
revoke execute on function public.collabio_request_duplicates(text,text,text) from public,anon;
grant execute on function public.collabio_request_duplicates(text,text,text) to authenticated;

create function public.collabio_duplicate_batch(entries jsonb)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(coalesce(h.matches,'[]'::jsonb) order by e.n),'[]'::jsonb)
  from jsonb_array_elements(entries) with ordinality e(item,n)
  left join lateral (
    select jsonb_agg(to_jsonb(d)||jsonb_build_object('name',coalesce(s.name,'Partner'))) as matches
    from public.collabio_request_duplicates(e.item->>'page',e.item->>'anchor',e.item->>'target') d
    left join public.partnerships s on s.id=d.partnership_id
  ) h on true where e.n<=50;
$$;
revoke execute on function public.collabio_duplicate_batch(jsonb) from public,anon;
grant execute on function public.collabio_duplicate_batch(jsonb) to authenticated;

create or replace function public.log_request_status_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare recipient uuid; actor_name text;
declare source text := nullif(current_setting('collabio.status_source',true),'');
begin
  if old.status is distinct from new.status or old.rejection_reason is distinct from new.rejection_reason then
    if new.status = 'overdue' and new.was_overdue and not old.was_overdue then
      actor_name := 'Collabio reminder';
    elsif source in ('link_checker','link_checker_undo') then
      actor_name := 'Link checker';
    else
      select full_name into actor_name from public.profiles where id=coalesce(new.last_updated_by,auth.uid(),new.sender_id);
    end if;
    insert into public.request_activity(request_id,partner_id,actor_id,action_type,previous_value,new_value)
    values(new.id,new.partner_id,coalesce(new.last_updated_by,auth.uid(),new.sender_id),'status_changed',
      jsonb_strip_nulls(jsonb_build_object('status',old.status::text,'reason',old.rejection_reason)),
      jsonb_strip_nulls(jsonb_build_object('status',new.status::text,'reason',new.rejection_reason,'actor_name',actor_name,'source',source)));
    select case when new.last_updated_by=p.user_a_id then p.user_b_id else p.user_a_id end into recipient
      from public.partnerships p where p.id=new.partnership_id;
    if recipient is not null and old.status is distinct from new.status and actor_name is distinct from 'Collabio reminder'
      and source is distinct from 'link_checker' then
      insert into public.notifications(recipient_id,actor_id,request_id,type,title,description)
      values(recipient,coalesce(new.last_updated_by,auth.uid(),new.sender_id),new.id,'request_status_changed','Request status updated',
        coalesce(actor_name,'A workspace member')||' changed request #'||new.partner_request_number||' from '||replace(old.status::text,'_',' ')||' to '||replace(new.status::text,'_',' ')||'.');
    end if;
  end if;
  return new;
end;
$$;


commit;
