import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key,email text,banned_until timestamptz,deleted_at timestamptz,raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select current_user::text $$;
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key,bucket_id text,name text);
  create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
  create publication supabase_realtime;
  create schema realtime; create table realtime.messages(extension text);
  create function realtime.topic() returns text language sql stable as $$select null::text$$;
  grant usage on schema public,auth to authenticated,service_role;
  alter default privileges in schema public grant all on tables to service_role;
`);
const directory = "supabase/migrations";
for (const file of (await fs.readdir(directory))
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  try {
    await db.exec(await fs.readFile(directory + "/" + file, "utf-8"));
    console.log("Applied", file);
  } catch (error) {
    console.error(file, error.message);
    process.exit(1);
  }
}
const admin = "38d2e250-84d9-4a33-b543-bb8fde3773fc";
const partner = "8c5f7751-83c9-42d6-b1c7-3e1bbb1bf17f";
const pair = "adc1d3ac-44ef-442e-949e-fdd5a30e44a5";
await db.exec(`
 insert into auth.users(id,email,raw_user_meta_data) values ('${admin}','admin@example.com','{}'),('${partner}','partner@example.com','{}');
 update public.profiles set full_name='Admin',role='admin',account_status='active' where id='${admin}';
 update public.profiles set full_name='Partner',role='partner',account_status='active' where id='${partner}';
 insert into public.partnerships(id,name,user_a_id,user_b_id,created_by) values('${pair}','Publisher','${admin}','${partner}','${admin}');
 update public.app_settings set value='1' where key='ai_monthly_request_cap';
`);
const scalar = async (sql) =>
  Object.values((await db.query(sql)).rows[0] ?? {})[0];
assert.ok(
  await scalar(
    `select public.collabio_reserve_ai_use('${admin}','mock','demo')`,
  ),
);
assert.equal(
  await scalar(
    `select public.collabio_reserve_ai_use('${admin}','mock','demo')`,
  ),
  null,
);
assert.equal(
  await scalar(
    `select public.collabio_reserve_ai_use('${partner}','mock','demo')`,
  ),
  null,
);
assert.equal(
  await scalar(
    `select public.delete_collabio_partner('${admin}','${partner}')`,
  ),
  true,
);
assert.equal(
  await scalar(
    `select count(*)::int from public.listed_partnerships where id='${pair}'`,
  ),
  0,
);
await assert.rejects(
  scalar(`select public.restore_collabio_partner('${partner}','${partner}')`),
  /Admin required/,
);
assert.equal(
  await scalar(
    `select public.restore_collabio_partner('${admin}','${partner}')`,
  ),
  "restored",
);
assert.equal(
  await scalar(
    `select public.restore_collabio_partner('${admin}','${partner}')`,
  ),
  "already_active",
);
assert.equal(
  await scalar(
    `select count(*)::int from public.listed_partnerships where id='${pair}'`,
  ),
  1,
);
assert.equal(
  await scalar(
    `select count(*)::int from public.request_activity where action_type='partner_restored'`,
  ),
  1,
);
assert.ok(await scalar(`select public.collabio_dashboard_today('${admin}')`));
assert.deepEqual(await scalar("select public.collabio_automation_tick()"), {
  warnings: 0,
  closed: 0,
  statements: 0,
});
const old = "91e40aef-cb87-4db8-a9a5-b79839015227";
const accepted = "26f410dc-0139-4285-955f-f862a1ea9e59";
await db.exec(`
 insert into public.requests(id,partnership_id,partner_id,sender_id,receiver_id,direction,link_side,placement_page_url,anchor_text,target_link,status,created_at)
 values('${old}','${pair}','${partner}','${admin}','${partner}','admin_to_partner','a','https://publisher.example/article','test','https://example.com','new_request', now()-interval '10 days'),
 ('${accepted}','${pair}','${partner}','${admin}','${partner}','admin_to_partner','a','https://publisher.example/accepted','test','https://example.com','accepted', now()-interval '10 days');
 update public.app_settings set value=jsonb_set(value,'{staleEnabled}','true') where key='workspace_automation';
`);
assert.equal(
  (await scalar("select public.collabio_automation_tick()")).warnings,
  1,
);
assert.equal(
  (await scalar("select public.collabio_automation_tick()")).warnings,
  0,
);
assert.equal(
  await scalar(
    "select count(*)::int from public.collabio_claim_automation_deliveries()",
  ),
  1,
);
assert.equal(
  await scalar(
    "select count(*)::int from public.collabio_claim_automation_deliveries()",
  ),
  0,
);
assert.equal(
  (await scalar("select public.collabio_automation_tick()")).closed,
  0,
);
await db.exec(
  "update public.automation_deliveries set state='sent',sent_at=now()-interval '3 days'",
);
assert.equal(
  (await scalar("select public.collabio_automation_tick()")).closed,
  1,
);
assert.equal(
  (await scalar("select public.collabio_automation_tick()")).closed,
  0,
);
assert.equal(
  await scalar(`select status from public.requests where id='${old}'`),
  "cancelled",
);
assert.equal(
  await scalar(`select status from public.requests where id='${accepted}'`),
  "accepted",
);
assert.equal(
  await scalar(
    "select count(*)::int from public.request_activity where action_type='auto_cancelled_no_response'",
  ),
  1,
);

await db.exec(`
 insert into public.push_subscriptions(user_id,endpoint,p256dh,auth)
 values ('${partner}','https://fcm.googleapis.com/demo','fixture','fixture');
 insert into public.notifications(recipient_id,actor_id,request_id,type,title,description)
 values ('${partner}','${admin}','${accepted}','new_request_received','fixture','should not be part of push payload');
`);
const monthZone = "Etc/GMT+12";
const localDay = new Intl.DateTimeFormat("en", {
  timeZone: monthZone,
  day: "numeric",
}).format(new Date());
if (localDay === "1") {
  await db.exec(`insert into public.collabio_user_preferences(user_id,timezone) values('${admin}','${monthZone}')
 on conflict (user_id) do update set timezone=excluded.timezone;
 update public.app_settings set value=jsonb_set(value,'{statementsEnabled}','true') where key='workspace_automation';`);
  assert.equal(
    (await scalar("select public.collabio_automation_tick()")).statements,
    1,
  );
  assert.equal(
    (await scalar("select public.collabio_automation_tick()")).statements,
    0,
  );
  await db.exec(
    "update public.automation_deliveries set state='sent',sent_at=now() where kind='monthly_statement'",
  );
  assert.equal(
    await scalar("select public.collabio_summarize_automation_statements()"),
    1,
  );
  assert.equal(
    await scalar("select public.collabio_summarize_automation_statements()"),
    0,
  );
  console.log("Monthly statement lease and summary repeat checks passed.");
}
const push = (await db.query("select * from public.collabio_claim_push(null)"))
  .rows;
assert.equal(push.length, 1);
assert.equal(push[0].event, "new_request");
assert.match(push[0].path, /^\/requests\?partner=/);
assert.equal(JSON.stringify(push).includes("should not be part"), false);
assert.equal(
  await scalar("select count(*)::int from public.collabio_claim_push(null)"),
  0,
);
console.log(
  "AI cap, restore permissions and idempotency, Today, stale warning, safe cancellation and push claim passed.",
);

const coworker = "0eb04511-39a7-47fd-bb25-dadbbccf28f4";
const colleaguePartner = "bd1ea797-a8f3-47d9-bf00-bf1edc964ae5";
const privateRequest = "490cac46-8679-46db-a6d1-9be567362021";
const shareHash = "2".repeat(64);
await db.exec(`
  insert into auth.users(id,email,raw_user_meta_data) values
    ('${coworker}','coworker@example.com','{}'),
    ('${colleaguePartner}','publisher@example.com','{}');
  insert into public.invitations(email,full_name,invited_by,token_hash,expires_at,invitation_kind)
  values ('coworker@example.com','Coworker','${admin}','team-hash',now()+interval '1 day','team');
`);
assert.equal(await scalar(`select public.accept_collabio_google_invitation('${coworker}','coworker@example.com','team-hash')`), "accepted");
assert.equal(await scalar(`select owner_id from public.collabio_team_members where member_id='${coworker}'`), admin);
assert.equal(await scalar(`select count(*)::int from public.partnerships where '${coworker}' in (user_a_id,user_b_id)`), 0);
assert.equal(await scalar(`select private_directory from public.profiles where id='${coworker}'`), true);

await db.exec(`
  insert into public.invitations(email,full_name,invited_by,token_hash,expires_at,invitation_kind)
  values ('publisher@example.com','Private Publisher','${coworker}','partner-hash',now()+interval '1 day','partner');
`);
assert.equal(await scalar(`select public.accept_collabio_google_invitation('${colleaguePartner}','publisher@example.com','partner-hash')`), "accepted");
const privatePair = await scalar(`select id from public.partnerships where
  '${coworker}' in(user_a_id,user_b_id) and '${colleaguePartner}' in(user_a_id,user_b_id) and workspace_private`);
assert.ok(privatePair);
await db.exec(`
  insert into public.requests(id,partnership_id,partner_id,sender_id,receiver_id,direction,link_side,placement_page_url,anchor_text,target_link)
  values('${privateRequest}','${privatePair}','${colleaguePartner}','${coworker}','${colleaguePartner}',
    'partner_to_admin','a','https://publisher.example/private','private anchor','https://example.com');
  insert into public.collabio_request_shares(request_id,created_by,token_hash,expires_at)
  values ('${privateRequest}','${coworker}','${shareHash}',now()+interval '7 days');
  grant select on public.partnerships,public.profiles,public.requests,public.partner_permissions to authenticated;
`);
assert.equal(await scalar(`select count(*)::int from public.collabio_request_choices('${admin}') where id='${privatePair}'`), 0);
assert.equal(await scalar(`select count(*)::int from public.collabio_dashboard_request_totals('${admin}') where partnership_id='${privatePair}'`), 0);
assert.equal(await scalar(`select count(*)::int from public.collabio_legacy_backup_requests where id='${privateRequest}'`), 0);
assert.equal(await scalar(`select count(*)::int from public.collabio_request_choices('${coworker}') where id='${privatePair}'`), 1);
assert.equal(await scalar(`select count(*)::int from public.collabio_request_choices('${coworker}') where id='${pair}'`), 0);
assert.equal(await scalar(`select count(*)::int from public.collabio_request_shares where token_hash='${shareHash}' and expires_at>now()`), 1);
await db.exec("set role authenticated");
for (const [actor, allowed] of [[admin, false], [partner, false], [coworker, true], [colleaguePartner, true]]) {
  await scalar(`select set_config('request.jwt.claim.sub','${actor}',false)`);
  assert.equal(await scalar(`select public.collabio_read_request('${privateRequest}')`), allowed);
  assert.equal(await scalar(`select count(*)::int from public.requests where id='${privateRequest}'`), Number(allowed));
  assert.equal(await scalar(`select count(*)::int from public.partnerships where id='${privatePair}'`), Number(allowed));
}
await assert.rejects(scalar("select count(*)::int from public.collabio_request_shares"), /permission denied/);
await db.exec("reset role");
await db.exec(`update public.collabio_request_shares set expires_at=now()-interval '1 day' where request_id='${privateRequest}'`);
assert.equal(await scalar(`select count(*)::int from public.collabio_request_shares where token_hash='${shareHash}' and expires_at>now()`), 0);

const coworkerCode = await scalar(`select connection_code from public.profiles where id='${coworker}'`);
assert.equal(await scalar(`select public.collabio_connect_accounts('${partner}','${coworkerCode}','request')`), null);
const pending = await scalar(`select id from public.collabio_connection_requests where sender_id='${partner}' and receiver_id='${coworker}'`);
assert.ok(pending);
await assert.rejects(scalar(`select public.collabio_connect_accounts('${admin}','${pending}','accept')`), /Request unavailable/);
const connected = await scalar(`select public.collabio_connect_accounts('${coworker}','${pending}','accept')`);
assert.ok(connected);
assert.equal(await scalar(`select workspace_private from public.partnerships where id='${connected}'`), true);
assert.equal(await scalar(`select public.collabio_connect_accounts('${partner}','${coworkerCode}','request')`), connected);
console.log("Team onboarding, private workspace read boundaries, share expiry and recipient-only connection acceptance passed.");

await db.close();
