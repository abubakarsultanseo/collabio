begin;

insert into public.app_settings(key,value) values
  ('workspace_automation','{"staleEnabled":false,"staleDays":7,"warningLead":2,"statementsEnabled":false}'::jsonb)
on conflict(key) do nothing;

create table public.statement_automation_overrides (
  partnership_id uuid primary key references public.partnerships(id) on delete cascade,
  enabled boolean not null,
  updated_by uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create table public.automation_deliveries (
  key text primary key,
  kind text not null check (kind in ('stale_warning','monthly_statement')),
  request_id uuid references public.requests(id) on delete cascade,
  partnership_id uuid not null references public.partnerships(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  admin_id uuid not null references public.profiles(id) on delete cascade,
  month text,
  zone text,
  payload jsonb,
  state text not null default 'queued' check (state in ('queued','sending','sent','skipped','failed')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  touched_at timestamptz not null default now(),
  sent_at timestamptz
);
create index automation_claim_idx on public.automation_deliveries(state,touched_at);
create index automation_request_idx on public.automation_deliveries(request_id);
create index automation_statement_idx on public.automation_deliveries(month,admin_id) where kind='monthly_statement';

create table public.automation_statement_summaries (
  admin_id uuid references public.profiles(id) on delete cascade,
  month text not null,
  created_at timestamptz not null default now(),
  primary key (admin_id,month)
);

alter table public.statement_automation_overrides enable row level security;
alter table public.automation_deliveries enable row level security;
alter table public.automation_statement_summaries enable row level security;
revoke all on public.statement_automation_overrides,public.automation_deliveries,public.automation_statement_summaries from public,anon,authenticated;
grant all on public.statement_automation_overrides,public.automation_deliveries,public.automation_statement_summaries to service_role;

create function public.collabio_stale_candidates(p_days integer, p_lead integer)
returns table(request_id uuid, partnership_id uuid, recipient_id uuid, admin_id uuid, due_to_close boolean)
language sql stable set search_path = '' as $$
  select r.id,r.partnership_id,r.receiver_id,case when s.role='admin' then s.id else t.id end,
    r.created_at <= now() - make_interval(days => p_days)
  from public.requests r
  join public.listed_partnerships p on p.id=r.partnership_id
  join public.profiles s on s.id=r.sender_id and s.account_status='active' and s.deleted_at is null
  join public.profiles t on t.id=r.receiver_id and t.account_status='active' and t.deleted_at is null
  where (s.role='admin' or t.role='admin') and t.email is not null
    and r.status in ('new_request','overdue') and r.import_key is null and r.first_viewed_at is null
    and r.created_at <= now() - make_interval(days => p_days-p_lead)
    and not exists(select 1 from public.request_comments c where c.request_id=r.id and c.author_id=r.receiver_id)
    and not exists(select 1 from public.request_activity a where a.request_id=r.id and a.actor_id=r.receiver_id and a.action_type='status_changed')
$$;

create function public.collabio_automation_tick()
returns jsonb language plpgsql set search_path = '' as $$
declare
  cfg jsonb;
  d integer;
  lead integer;
  warnings integer := 0;
  closed integer := 0;
  statements integer := 0;
  item record;
begin
  perform pg_advisory_xact_lock(23904372);
  select value into cfg from public.app_settings where key='workspace_automation';
  d := coalesce((cfg->>'staleDays')::integer,7);
  lead := coalesce((cfg->>'warningLead')::integer,2);
  if (cfg->>'staleEnabled')::boolean is true and d between 2 and 60 and lead between 1 and d-1 then
    with inserted as (
      insert into public.automation_deliveries(key,kind,request_id,partnership_id,recipient_id,admin_id,payload)
      select 'stale:'||c.request_id,'stale_warning',c.request_id,c.partnership_id,c.recipient_id,c.admin_id,
        jsonb_build_object('lead',lead,'days',d)
      from public.collabio_stale_candidates(d,lead) c
      where not exists(select 1 from public.automation_deliveries existing where existing.key='stale:'||c.request_id)
      limit 50
      on conflict(key) do nothing
      returning request_id,recipient_id
    )
    insert into public.notifications(request_id,recipient_id,type,title,description)
    select request_id,recipient_id,'stale_warning','Request awaiting a response',
      'Please review this request. It may close automatically after the warning period.' from inserted;
    get diagnostics warnings = row_count;

    for item in
      select r.id,r.status::text as previous,r.partner_id,c.admin_id
      from public.collabio_stale_candidates(d,lead) c
      join public.automation_deliveries w on w.key='stale:'||c.request_id and w.state='sent'
      join public.requests r on r.id=c.request_id
      where c.due_to_close and w.sent_at <= now() - make_interval(days => greatest(lead,(w.payload->>'lead')::integer))
      limit 50 for update of r skip locked
    loop
      if exists(select 1 from public.collabio_stale_candidates(d,lead) c where c.request_id=item.id and c.due_to_close) then
        -- Same request update and built-in status/activity/notifications triggers as the manual path.
        update public.requests set status='cancelled',rejection_reason=null,updated_at=now(),last_updated_by=item.admin_id
          where id=item.id and status::text=item.previous and first_viewed_at is null;
        if found then
          insert into public.request_activity(request_id,partner_id,actor_id,action_type,previous_value,new_value)
          values(item.id,item.partner_id,item.admin_id,'auto_cancelled_no_response',
            jsonb_build_object('status',item.previous),'{"status":"cancelled","reason":"Auto-cancelled (no response)"}'::jsonb);
          closed := closed + 1;
        end if;
      end if;
    end loop;
  end if;

  if (cfg->>'statementsEnabled')::boolean is true then
    insert into public.automation_deliveries(key,kind,partnership_id,recipient_id,admin_id,month,zone)
    select 'statement:'||p.id||':'||month.previous, 'monthly_statement',p.id,t.id,a.id,month.previous,coalesce(z.timezone,'Asia/Karachi')
    from public.listed_partnerships p
    join public.profiles a on a.id in(p.user_a_id,p.user_b_id) and a.role='admin' and a.account_status='active'
    join public.profiles t on t.id in(p.user_a_id,p.user_b_id) and t.role='partner' and t.account_status='active' and t.email is not null
    left join public.collabio_user_preferences z on z.user_id=a.id
    left join public.statement_automation_overrides o on o.partnership_id=p.id
    cross join lateral (
      select to_char(date_trunc('month', now() at time zone coalesce(z.timezone,'Asia/Karachi')) - interval '1 month','YYYY-MM') as previous
    ) month
    where coalesce(o.enabled,true) and extract(day from now() at time zone coalesce(z.timezone,'Asia/Karachi'))=1
    on conflict(key) do nothing;
    get diagnostics statements = row_count;
  end if;
  return jsonb_build_object('warnings',warnings,'closed',closed,'statements',statements);
end;
$$;

create function public.collabio_claim_automation_deliveries()
returns setof public.automation_deliveries language sql set search_path = '' as $$
  with picked as (
    select a.key from public.automation_deliveries a
    join public.app_settings s on s.key='workspace_automation'
    where ((a.kind='stale_warning' and (s.value->>'staleEnabled')::boolean is true) or
      (a.kind='monthly_statement' and (s.value->>'statementsEnabled')::boolean is true))
      and a.created_at > now() - interval '24 hours'
      and (a.state='queued' or (a.state='sending' and a.touched_at < now()-interval '4 minutes'))
      and a.attempts<5
    order by a.created_at,a.key limit 8 for update of a skip locked
  )
  update public.automation_deliveries a set state='sending',touched_at=now(),attempts=a.attempts+1
  from picked p where a.key=p.key returning a.*
$$;

create function public.collabio_summarize_automation_statements()
returns integer language plpgsql set search_path = '' as $$
declare total integer;
begin
  with ready as (
    select d.admin_id,d.month,count(*) filter(where d.state='sent') as sent
    from public.automation_deliveries d
    join public.profiles p on p.id=d.admin_id and p.account_status='active' and p.deleted_at is null
    where d.kind='monthly_statement' and d.created_at > now()-interval '2 days'
    group by d.admin_id,d.month
    having count(*) filter(where d.state='sent') > 0
      and count(*) filter(where d.state in ('queued','sending') and d.created_at > now()-interval '24 hours')=0
  ), inserted as (
    insert into public.automation_statement_summaries(admin_id,month)
    select admin_id,month from ready on conflict do nothing returning admin_id,month
  )
  insert into public.notifications(recipient_id,type,title,description)
  select i.admin_id,'automated_statements','Monthly statements sent',
    r.sent || ' statement(s) for ' || i.month || ' were emailed.'
  from inserted i join ready r on r.admin_id=i.admin_id and r.month=i.month;
  get diagnostics total=row_count;
  return total;
end;
$$;

revoke all on function public.collabio_stale_candidates(integer,integer),public.collabio_automation_tick(),
  public.collabio_claim_automation_deliveries(),public.collabio_summarize_automation_statements() from public,anon,authenticated;
grant execute on function public.collabio_stale_candidates(integer,integer),public.collabio_automation_tick(),
  public.collabio_claim_automation_deliveries(),public.collabio_summarize_automation_statements() to service_role;

commit;
