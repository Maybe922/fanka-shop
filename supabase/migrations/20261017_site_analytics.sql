-- Anonymous, coarse page analytics. No IPs, URLs, email addresses, or order IDs.
begin;
create table if not exists public.site_visit_events (
  event_id uuid primary key,
  visitor_key text not null check (visitor_key ~ '^[a-f0-9]{64}$'),
  page text not null check (page in ('home','help','checkout','payment','order','orders')),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists site_visits_time_idx on public.site_visit_events(created_at);
create index if not exists site_visits_visitor_time_idx on public.site_visit_events(visitor_key,created_at);
alter table public.site_visit_events enable row level security;
revoke all on public.site_visit_events from public, anon, authenticated;
create table if not exists public.site_analytics_meta (
  id boolean primary key default true check(id),
  started_at timestamptz not null default clock_timestamp()
);
insert into public.site_analytics_meta(id) values(true) on conflict do nothing;
alter table public.site_analytics_meta enable row level security;
revoke all on public.site_analytics_meta from public, anon, authenticated;

create or replace function public.record_site_visit(p_event_id uuid, p_visitor_key text, p_page text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz;
begin
  if p_event_id is null or p_visitor_key is null or p_visitor_key !~ '^[a-f0-9]{64}$' or p_page is null or p_page not in ('home','help','checkout','payment','order','orders') then
    raise exception 'invalid visit';
  end if;
  -- Serialize caps + inserts, including simultaneous events across application workers.
  perform pg_advisory_xact_lock(7164017201);
  v_now := clock_timestamp();
  delete from public.site_visit_events where created_at < v_now - interval '100 days';
  if exists(select 1 from public.site_visit_events where event_id=p_event_id) then return false; end if;
  if (select count(*) from public.site_visit_events where visitor_key=p_visitor_key and created_at>v_now-interval '1 minute') >= 30 then return false; end if;
  if (select count(*) from public.site_visit_events where created_at>v_now-interval '1 minute') >= 600 then return false; end if;
  insert into public.site_visit_events(event_id,visitor_key,page,created_at) values(p_event_id,p_visitor_key,p_page,v_now);
  return true;
end;
$$;
revoke all on function public.record_site_visit(uuid,text,text) from public, anon, authenticated;
grant execute on function public.record_site_visit(uuid,text,text) to service_role;

create or replace function public.get_site_analytics(p_start date, p_end date, p_admin_emails text[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_from timestamptz := p_start::timestamp at time zone 'Asia/Shanghai';
  v_until timestamptz := (p_end + 1)::timestamp at time zone 'Asia/Shanghai';
  v_today_from timestamptz := v_today::timestamp at time zone 'Asia/Shanghai';
  v_result jsonb;
begin
  if p_start is null or p_end is null or p_start>p_end or p_end>v_today or p_start<v_today-89 then raise exception 'invalid range'; end if;
  with visits as materialized (
    select visitor_key,page,created_at from public.site_visit_events where created_at>=v_from and created_at<v_until
  ), members as materialized (
    -- Count first verified registration, not unverified OTP requests or repeat logins.
    select email_confirmed_at as registered_at from auth.users
    where email_confirmed_at is not null and deleted_at is null
      and not (lower(coalesce(email,'')) = any(coalesce(p_admin_emails,'{}')))
  ), daily_visits as (
    select (created_at at time zone 'Asia/Shanghai')::date as day, count(*) as views, count(distinct visitor_key) as visitors from visits group by 1
  ), daily_members as (
    select (registered_at at time zone 'Asia/Shanghai')::date as day,count(*) as registrations from members where registered_at>=v_from and registered_at<v_until group by 1
  ), days as (
    select p_start + i as day from generate_series(0,p_end-p_start) i
  )
  select jsonb_build_object(
    'start',p_start,'end',p_end,'startedAt',(select started_at from public.site_analytics_meta where id),'generatedAt',clock_timestamp(),
    'visitors',(select count(distinct visitor_key) from visits),'views',(select count(*) from visits),
    'todayVisitors',(select count(distinct visitor_key) from public.site_visit_events where created_at>=v_today_from and created_at<v_today_from+interval '1 day'),
    'todayViews',(select count(*) from public.site_visit_events where created_at>=v_today_from and created_at<v_today_from+interval '1 day'),
    'registrations',(select count(*) from members where registered_at>=v_from and registered_at<v_until),
    'todayRegistrations',(select count(*) from members where registered_at>=v_today_from and registered_at<v_today_from+interval '1 day'),
    'totalRegistered',(select count(*) from members),
    'daily',(select jsonb_agg(jsonb_build_object('day',d.day,'visitors',coalesce(v.visitors,0),'views',coalesce(v.views,0),'registrations',coalesce(m.registrations,0)) order by d.day) from days d left join daily_visits v using(day) left join daily_members m using(day)),
    'pages',(select coalesce(jsonb_agg(x order by x.views desc),'[]'::jsonb) from (select page,count(*) as views,count(distinct visitor_key) as visitors from visits group by page) x)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.get_site_analytics(date,date,text[]) from public, anon, authenticated;
grant execute on function public.get_site_analytics(date,date,text[]) to service_role;
commit;
