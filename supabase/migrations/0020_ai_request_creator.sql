begin;

create table public.extension_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null check (char_length(label) between 1 and 80),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create table public.ai_request_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source text not null check (source in ('tool','extension')),
  page_url text not null,
  anchor_text text not null,
  target_link text not null,
  provider text not null check (provider in ('openai','anthropic','mock')),
  model text not null,
  result jsonb not null,
  chosen_index integer not null default 0 check (chosen_index between 0 and 2),
  formatted_text text not null,
  partnership_id uuid references public.partnerships(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','used')),
  created_at timestamptz not null default now()
);

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('openai','anthropic','mock')),
  model text not null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  created_at timestamptz not null default now()
);

create index extension_tokens_owner_idx on public.extension_tokens(user_id, created_at desc);
create index ai_drafts_owner_idx on public.ai_request_drafts(user_id, created_at desc);
create index ai_usage_month_idx on public.ai_usage(created_at);

alter table public.extension_tokens enable row level security;
alter table public.ai_request_drafts enable row level security;
alter table public.ai_usage enable row level security;
revoke all on public.extension_tokens, public.ai_request_drafts, public.ai_usage from anon, authenticated;
grant select, delete on public.ai_request_drafts to authenticated;
grant all on public.extension_tokens, public.ai_request_drafts, public.ai_usage to service_role;

create policy ai_drafts_read_own on public.ai_request_drafts for select to authenticated
  using (user_id = auth.uid() and public.is_admin() and public.is_active_user());
create policy ai_drafts_delete_own on public.ai_request_drafts for delete to authenticated
  using (user_id = auth.uid() and public.is_admin() and public.is_active_user());

insert into public.app_settings(key,value) values
  ('ai_default_provider','"openai"'::jsonb),
  ('ai_monthly_request_cap','300'::jsonb),
  ('ai_custom_instructions','""'::jsonb),
  ('ai_enabled','true'::jsonb)
on conflict(key) do nothing;

create function public.collabio_reserve_ai_use(p_user uuid,p_provider text,p_model text)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_cap integer;
  v_id uuid;
  v_month timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(23904371);
  if not exists (select 1 from public.profiles where id=p_user and role='admin'
    and account_status='active' and deleted_at is null) then return null; end if;
  if coalesce((select value from public.app_settings where key='ai_enabled'),'false'::jsonb)
    <> 'true'::jsonb then return null; end if;
  select (value #>> '{}')::integer into v_cap from public.app_settings where key='ai_monthly_request_cap';
  v_month := date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
  if (select count(*) from public.ai_usage where created_at>=v_month) >= coalesce(v_cap,300)
    then return null; end if;
  insert into public.ai_usage(user_id,provider,model) values(p_user,p_provider,p_model)
    returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.collabio_reserve_ai_use(uuid,text,text) from public,anon,authenticated;
grant execute on function public.collabio_reserve_ai_use(uuid,text,text) to service_role;
commit;
