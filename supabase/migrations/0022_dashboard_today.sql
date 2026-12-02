begin;

create function public.collabio_dashboard_today(p_viewer uuid)
returns jsonb language sql stable set search_path = '' as $$
  with viewer as (
    select u.id, u.role, coalesce(t.timezone, 'Asia/Karachi') as zone,
      (u.role = 'admin' or a.view_requests is distinct from false) as can_read
    from public.profiles u
    left join public.partner_permissions a on a.partner_id = u.id
    left join public.collabio_user_preferences t on t.user_id = u.id
    where u.id = p_viewer and u.account_status = 'active' and u.deleted_at is null
  ), scope as (
    select p.id from public.listed_partnerships p cross join viewer v
    where v.can_read and (v.role = 'admin' or v.id in (p.user_a_id, p.user_b_id))
  ), totals as (
    select count(*) filter (where r.receiver_id = v.id and r.status in ('new_request','seen','reviewing','overdue') and r.import_key is null) as waiting,
      count(*) filter (where r.receiver_id = v.id and r.status in ('new_request','seen','reviewing','overdue')
        and r.deadline_at >= now() and (r.deadline_at at time zone v.zone)::date = (now() at time zone v.zone)::date) as deadline_today,
      count(*) filter (where r.status = 'live' and (h.removed_at is not null or h.link_status = 'verified_anchor_changed')) as links_changed
    from public.requests r join scope s on s.id = r.partnership_id
    cross join viewer v left join public.request_link_health h on h.request_id = r.id
  )
  select jsonb_build_object('waiting',totals.waiting,'deadlineToday',totals.deadline_today,'linksChanged',totals.links_changed,
    'unreadChats', public.collabio_chat_unread_total(p_viewer))
  from totals where exists(select 1 from viewer)
$$;
revoke all on function public.collabio_dashboard_today(uuid) from public, anon, authenticated;
grant execute on function public.collabio_dashboard_today(uuid) to service_role;

create function public.collabio_next_review_day(p_viewer uuid)
returns timestamptz language sql stable set search_path='' as $$
  select (((now() at time zone zone)::date + 1)::timestamp at time zone zone)
  from (
    select coalesce((select timezone from public.collabio_user_preferences where user_id=p_viewer),'Asia/Karachi') as zone
  ) preference
$$;
revoke all on function public.collabio_next_review_day(uuid) from public,anon,authenticated;
grant execute on function public.collabio_next_review_day(uuid) to service_role;

commit;
