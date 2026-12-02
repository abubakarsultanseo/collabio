# Deleted partner recovery

App ka **Delete partner** profile ko deactivated mark karta hai, deleted date set karta hai, pending invitations revoke karta hai aur pending reminders close karta hai. Requests, partnership aur chat records usi profile ID se linked rehte hain. **Team & Invitations → Deleted partners → Restore** original profile active karta hai aur existing workspace wapas list mein aata hai. Confirmation aur audit entry zaroori hain. Restore ke baad **Send fresh invitation** existing partnership wale admin ke liye available hai. Partner apne original Google account se bhi sign in kar sakta hai.

Justin ke live project ka result tab maloom hoga jab neeche ka read-only check run ho. Yeh records change nahi karta aur chat ka text nahi dikhata.

1. **Supabase Dashboard → Project → SQL Editor → New query** kholein.
2. Neeche ka SQL paste karein. Agar Justin ka registered email alag tha, sirf quoted email replace karein.
3. **Run** dabayein. `auth_accounts`, `profiles`, `partnerships`, `request_count`, aur chat counts result mein nazar aayenge.

```sql
with target as (
  select 'justin@tech24hours.net'::text as email
), person as (
  select u.id from auth.users u, target t where lower(u.email)=t.email
  union
  select p.id from public.profiles p, target t where lower(p.email)=t.email
), pairs as (
  select p.id from public.partnerships p
  where p.user_a_id in (select id from person)
     or p.user_b_id in (select id from person)
), work as (
  select id from public.requests
  where partnership_id in (select id from pairs)
     or partner_id in (select id from person)
)
select
  (select count(*) from auth.users where id in (select id from person) and deleted_at is null) as auth_accounts,
  (select count(*) from public.profiles where id in (select id from person)) as profiles,
  (select string_agg(account_status::text, ', ') from public.profiles where id in (select id from person)) as account_status,
  (select max(deleted_at) from public.profiles where id in (select id from person)) as profile_deleted_at,
  (select count(*) from pairs) as partnerships,
  (select count(*) from work) as request_count,
  (select count(*) from public.request_comments where request_id in (select id from work)) as request_chat_count,
  (select count(*) from public.direct_chat_messages where partner_id in (select id from person)) as direct_chat_count;
```

Agar Auth aur profile mil jayein aur deleted date ho, Restore use karein. Agar counts zero hon, pehle original email/ID aur backups verify karein. Current foreign keys requests, partnerships aur chats ko original profile se bind karti hain aur in references ke hote hue hard delete ko rok sakti hain. Code mein hard-delete re-link add nahi kiya gaya. Agar data physically remove ho chuka hai, sirf available Supabase backup ya applicable backup export se recovery assess karein.
