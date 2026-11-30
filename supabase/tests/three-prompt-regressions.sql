-- Local or disposable Supabase project only. Every fixture is rolled back.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('f0000000-0000-4000-8000-000000000001','workflow-test-admin@example.invalid','{"full_name":"Test Admin"}'),
 ('f0000000-0000-4000-8000-000000000002','workflow-test-a@example.invalid','{"full_name":"Test Partner A"}'),
 ('f0000000-0000-4000-8000-000000000003','workflow-test-b@example.invalid','{"full_name":"Test Partner B"}'),
 ('f0000000-0000-4000-8000-000000000004','workflow-test-outsider@example.invalid','{"full_name":"Test Outsider"}');
update public.profiles set account_status='active' where id::text like 'f0000000-0000-4000-8000-%';
update public.profiles set role='admin' where id='f0000000-0000-4000-8000-000000000001';
insert into public.partner_permissions(partner_id,update_request_status)
values('f0000000-0000-4000-8000-000000000002',true),('f0000000-0000-4000-8000-000000000003',true)
on conflict(partner_id) do update set update_request_status=true;
insert into public.partnerships(id,name,user_a_id,user_b_id,created_by) values
 ('f1000000-0000-4000-8000-000000000001','Test A','f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002','f0000000-0000-4000-8000-000000000001'),
 ('f1000000-0000-4000-8000-000000000002','Test B','f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000003','f0000000-0000-4000-8000-000000000001');
insert into public.requests(id,partnership_id,partner_id,sender_id,receiver_id,direction,link_side,placement_page_url,anchor_text,target_link,request_type)
values ('f2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002',
 'f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002',
 'admin_to_partner','b','https://www.example.com/page/?utm_source=test','Exact Anchor','https://target.example/a','link_insertion');
insert into public.collabio_direct_topics(admin_id,partner_id) values
 ('f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002'),
 ('f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000003');
insert into public.collabio_chat_uploads(id,owner_id,thread_key,storage_path,original_name,mime_type,size_bytes)
values('f4000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002',
 'direct/f0000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000002','test/direct.txt','direct.txt','text/plain',4);
select public.collabio_save_chat('f3000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002',
 'direct',null,'f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002','File test',null,'f4000000-0000-4000-8000-000000000001');
select public.collabio_save_chat('f3000000-0000-4000-8000-000000000002','f0000000-0000-4000-8000-000000000002',
 'request','f2000000-0000-4000-8000-000000000001',null,null,'Request chat test',null,null);
insert into public.message_reactions(message_id,message_kind,user_id,emoji)
values('f3000000-0000-4000-8000-000000000001','direct','f0000000-0000-4000-8000-000000000002','👍');

set local role authenticated;
select set_config('request.jwt.claim.sub','f0000000-0000-4000-8000-000000000002',true);
do $$
begin
  assert exists(select 1 from public.direct_chat_messages where id='f3000000-0000-4000-8000-000000000001'), 'message owner cannot read their message';
  assert exists(select 1 from public.message_attachments where message_id='f3000000-0000-4000-8000-000000000001'), 'message owner cannot read own attachment';
  assert exists(select 1 from public.request_link_health where request_id='f2000000-0000-4000-8000-000000000001'), 'partner cannot read own link health';
  assert public.collabio_chat_topic_access('collabio:direct:f0000000-0000-4000-8000-000000000001:f0000000-0000-4000-8000-000000000002'), 'own realtime topic denied';
  assert not public.collabio_chat_topic_access('collabio:direct:f0000000-0000-4000-8000-000000000001:f0000000-0000-4000-8000-000000000003'), 'other partner realtime access';
  assert exists(select 1 from public.collabio_request_duplicates('http://example.com/page','',null)
    where id='f2000000-0000-4000-8000-000000000001'), 'URL duplicate normalization failed';
  assert not has_function_privilege('authenticated','public.collabio_use_email_action(text,text,text)','EXECUTE'), 'client can directly redeem token';
  assert not has_table_privilege('authenticated','public.request_email_actions','SELECT'), 'client can read token hashes';
  assert not has_table_privilege('authenticated','public.request_link_health','UPDATE'), 'partner can write link health';
end $$;

select set_config('request.jwt.claim.sub','f0000000-0000-4000-8000-000000000003',true);
do $$
begin
  assert not exists(select 1 from public.direct_chat_messages where id='f3000000-0000-4000-8000-000000000001'), 'other partner can read direct message';
  assert not exists(select 1 from public.message_attachments where message_id='f3000000-0000-4000-8000-000000000001'), 'other partner attachment leak';
  assert not exists(select 1 from public.message_reactions where message_id='f3000000-0000-4000-8000-000000000001'), 'other partner reaction leak';
  assert not exists(select 1 from public.request_link_health where request_id='f2000000-0000-4000-8000-000000000001'), 'other partner link health leak';
  assert not exists(select 1 from public.collabio_request_duplicates('http://example.com/page','',null)
    where id='f2000000-0000-4000-8000-000000000001'), 'duplicate search leaks request';
  assert not public.collabio_chat_topic_access('collabio:request:f2000000-0000-4000-8000-000000000001'), 'other partner request topic leak';
end $$;
select set_config('request.jwt.claim.sub','f0000000-0000-4000-8000-000000000004',true);
do $$
begin
  assert not public.collabio_chat_topic_access('collabio:direct:f0000000-0000-4000-8000-000000000001:f0000000-0000-4000-8000-000000000002'), 'outsider topic leak';
  assert not exists(select 1 from public.message_attachments where message_id='f3000000-0000-4000-8000-000000000001'), 'outsider attachment leak';
end $$;
reset role;

insert into public.request_email_actions(token_hash,request_id,recipient_id,action,revision,expires_at)
select key, id,receiver_id,action::public.request_status,status_revision,expires
from public.requests cross join (values
 (repeat('a',64),'accepted',now()+interval '1 hour'),(repeat('b',64),'reviewing',now()+interval '1 hour'),
 (repeat('c',64),'accepted',now()-interval '1 hour'),(repeat('d',64),'live',now()+interval '1 hour')
) as tests(key,action,expires)
where id='f2000000-0000-4000-8000-000000000001';

do $$
declare fixture_request uuid := 'f2000000-0000-4000-8000-000000000001';
declare partner uuid := 'f0000000-0000-4000-8000-000000000002';
declare lease uuid := 'f5000000-0000-4000-8000-000000000001';
declare revised timestamptz;
declare alerts integer;
begin
  assert public.collabio_use_email_action(repeat('c',64),null,null) is null, 'expired token accepted';
  assert public.collabio_use_email_action(repeat('d',64),null,null) is null, 'invalid transition accepted';
  update public.partner_permissions set update_request_status=false where partner_id=partner;
  assert public.collabio_use_email_action(repeat('a',64),null,null) is null, 'revoked permission token accepted';
  update public.partner_permissions set update_request_status=true where partner_id=partner;
  update public.profiles set account_status='deactivated' where id=partner;
  assert public.collabio_use_email_action(repeat('a',64),null,null) is null, 'deactivated recipient token accepted';
  update public.profiles set account_status='active' where id=partner;
  assert public.collabio_use_email_action(repeat('a',64),null,null)=fixture_request, 'valid token rejected';
  assert public.collabio_use_email_action(repeat('a',64),null,null) is null, 'token replay accepted';
  assert public.collabio_use_email_action(repeat('b',64),null,null) is null, 'token not revoked on status change';
  assert exists(select 1 from public.request_activity a where a.request_id=fixture_request and a.new_value->>'source'='email'), 'email status audit missing';

  insert into public.app_settings(key,value) values('link_checker','{"alerts":false}') on conflict(key) do update set value=excluded.value;
  perform 1 from public.collabio_claim_link_checks(lease,1,fixture_request);
  assert not exists(select 1 from public.collabio_claim_link_checks(gen_random_uuid(),1,fixture_request)), 'check double claimed';
  select updated_at into revised from public.requests where id=fixture_request;
  assert public.collabio_finish_link_check(fixture_request,lease,revised,'{"link_status":"verified"}','{"trigger":"scheduled","result":"verified"}',
    'link_auto_live','Verified','Verified',null,true,false), 'shadow check was not saved';
  assert (select status from public.requests where id=fixture_request)='accepted', 'shadow mode auto edited status';
  assert not exists(select 1 from public.link_checker_email_outbox e where e.request_id=fixture_request), 'shadow mode emailed';

  update public.app_settings set value='{"alerts":true}' where key='link_checker';
  perform 1 from public.collabio_claim_link_checks(lease,1,fixture_request);
  assert public.collabio_finish_link_check(fixture_request,lease,revised,'{"link_status":"verified"}',null,
    'link_auto_live','Verified','Verified',null,true,false), 'auto verification failed';
  assert (select status from public.requests where id=fixture_request)='live', 'eligible request was not marked Live';
  select count(*) into alerts from public.link_checker_email_outbox e where e.request_id=fixture_request;
  assert alerts=2, 'auto-live outbox did not include both sides';
  perform 1 from public.collabio_claim_link_checks(lease,1,fixture_request);
  select updated_at into revised from public.requests where id=fixture_request;
  assert public.collabio_finish_link_check(fixture_request,lease,revised,'{"ignore_link_check":true}',null,
    null,null,null,'f0000000-0000-4000-8000-000000000001',false,true), 'auto-Live undo failed';
  assert (select status from public.requests where id=fixture_request)='accepted', 'undo did not restore prior status';
end $$;

do $$
declare administrator uuid := 'f0000000-0000-4000-8000-000000000001';
declare partner uuid := 'f0000000-0000-4000-8000-000000000002';
declare batch_id uuid;
declare fixture_count integer;
declare workspace uuid := 'f1000000-0000-4000-8000-000000000001';
declare release_month date := date_trunc('month',now() at time zone 'Asia/Karachi')::date;
declare details jsonb;
begin
  assert (select count(*) from public.collabio_request_choices(administrator) where id::text like 'f1000000-%')=2, 'admin partner choices';
  assert (select count(*) from public.collabio_request_choices(partner))=1, 'partner choices leaked';
  details := public.collabio_exchange_statement(workspace,release_month,'Asia/Karachi');
  assert (details->>'a_sent')::integer=1, 'monthly statement totals incorrect';
  assert (details->>'a_due')::integer=(select side_a_due from public.partnership_exchange_summary where partnership_id=workspace), 'statement does not use existing balance';
  insert into public.collabio_user_preferences(user_id,digest_hour) values(partner,0) on conflict(user_id) do update set digest_hour=0;
  assert exists(select 1 from public.collabio_claim_digests(100) d where d.user_id=partner), 'eligible digest was not leased';
  assert not exists(select 1 from public.collabio_claim_digests(100) d where d.user_id=partner), 'digest was leased twice';
  details := public.collabio_digest_summary(partner,(now() at time zone 'Asia/Karachi')::date,'Asia/Karachi');
  assert (details->>'waiting')::integer=1, 'digest waiting count incorrect';
  select b.id,b.queued into batch_id,fixture_count from public.collabio_queue_link_batch(partner,workspace,false) b;
  assert fixture_count=0, 'paused request scheduled in bulk';
  update public.request_link_health set ignore_link_check=false where request_id='f2000000-0000-4000-8000-000000000001';
  select b.id,b.queued into batch_id,fixture_count from public.collabio_queue_link_batch(partner,workspace,false) b;
  assert fixture_count=1, 'eligible partner batch did not queue';
  assert (select queued from public.collabio_link_batch_progress(batch_id,partner))=1, 'batch owner progress missing';
  assert not exists(select 1 from public.collabio_link_batch_progress(batch_id,administrator)), 'batch progress leaks to another user';
  assert public.collabio_claim_link_domain('release-check.example',gen_random_uuid()), 'first domain lease failed';
  assert not public.collabio_claim_link_domain('release-check.example',gen_random_uuid()), 'overlapping domain lease acquired';
  assert public.collabio_claim_backup('release-sql-test'), 'first backup lease failed';
  assert not public.collabio_claim_backup('release-sql-test'), 'duplicate backup lease';
  assert public.collabio_rate_limit('release-sql-test',60,1), 'first rate limit claim failed';
  assert not public.collabio_rate_limit('release-sql-test',60,1), 'rate limit rate did not apply';
end $$;
rollback;
