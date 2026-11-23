-- Invitation attribution v1. Additive, transactional, no historical attribution backfill.
-- Service-only RPCs. Application must verify administrator/promoter identity on every request.
begin;
create table if not exists public.referral_promoters (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete restrict,
 code text not null unique check (code ~ '^[a-f0-9]{24}$'),
 status text not null default 'active' check (status in ('active','paused')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.referral_audit (
 id uuid primary key default gen_random_uuid(), promoter_id uuid not null references public.referral_promoters(id),
 actor_id uuid not null references auth.users(id), action text not null check(action in ('enable','pause','resume')),
 previous_status text, new_status text not null, created_at timestamptz not null default now()
);
-- A short-lived server-written intent is recorded BEFORE sending the OTP. No client metadata is consulted.
create table if not exists public.referral_intents (
 id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade,
 promoter_id uuid not null references public.referral_promoters(id), expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
create table if not exists public.referral_customers (
 id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete restrict,
 promoter_id uuid not null references public.referral_promoters(id), verified_at timestamptz not null,
 created_at timestamptz not null default now()
);
-- Record first verification even without a referral so subsequent logins cannot attach a source.
create table if not exists public.referral_verifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade,
 verified_at timestamptz not null, created_at timestamptz not null default now()
);
alter table public.orders add column if not exists referral_promoter_id uuid references public.referral_promoters(id);
create index if not exists referral_customers_promoter_verified on public.referral_customers(promoter_id,verified_at);
create index if not exists referral_orders_created on public.orders(referral_promoter_id,created_at) where referral_promoter_id is not null;
create index if not exists referral_orders_paid on public.orders(referral_promoter_id,paid_at) where referral_promoter_id is not null and status='paid';
create index if not exists referral_first_purchase on public.orders(user_id,paid_at,id) where status='paid';
create index if not exists referral_audit_promoter on public.referral_audit(promoter_id,created_at);
create index if not exists referral_intents_expiry on public.referral_intents(expires_at);

create or replace function public.referral_set_promoter(p_user uuid,p_actor uuid,p_status text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.referral_promoters; v_old text;
begin
 if p_status not in ('active','paused') then raise exception 'INVALID_STATUS'; end if;
 if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then raise exception 'VERIFIED_USER_REQUIRED'; end if;
 perform pg_advisory_xact_lock(hashtextextended('promoter:'||p_user::text,0));
 select * into v from public.referral_promoters where user_id=p_user for update;
 if not found then
  if p_status<>'active' then raise exception 'NOT_ENABLED'; end if;
  insert into public.referral_promoters(user_id,code) values(p_user,substr(replace(gen_random_uuid()::text,'-',''),1,24)) returning * into v;
  insert into public.referral_audit(promoter_id,actor_id,action,new_status) values(v.id,p_actor,'enable','active');
 elsif v.status<>p_status then
  v_old:=v.status;
  update public.referral_promoters set status=p_status,updated_at=now() where id=v.id;
  insert into public.referral_audit(promoter_id,actor_id,action,previous_status,new_status)
   values(v.id,p_actor,case when p_status='paused' then 'pause' else 'resume' end,v_old,p_status);
 end if;
 return v.id;
end $$;

create or replace function public.referral_stage(p_user uuid,p_code text,p_expires timestamptz)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_promoter uuid;
begin
 -- Same auth row lock as email verification. Old verified accounts can never stage or bind.
 perform 1 from auth.users where id=p_user and email_confirmed_at is null for update;
 if not found or exists(select 1 from public.referral_verifications where user_id=p_user) then return false; end if;
 if p_expires<=now() or p_expires>now()+interval '30 days' then return false; end if;
 select id into v_promoter from public.referral_promoters where code=p_code and status='active' and user_id<>p_user for share;
 if v_promoter is null then return false; end if;
 insert into public.referral_intents(user_id,promoter_id,expires_at) values(p_user,v_promoter,p_expires)
 on conflict(user_id) do update set promoter_id=excluded.promoter_id,expires_at=excluded.expires_at,created_at=now()
 where referral_intents.expires_at<=now();
 return true;
end $$;

create or replace function public.referral_on_verified()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_promoter uuid;
begin
 if new.email_confirmed_at is null then return new; end if;
 if tg_op='UPDATE' and old.email_confirmed_at is not null then return new; end if;
 insert into public.referral_verifications(user_id,verified_at) values(new.id,new.email_confirmed_at) on conflict(user_id) do nothing;
 if not found then return new; end if;
 select p.id into v_promoter from public.referral_intents i join public.referral_promoters p on p.id=i.promoter_id
 where i.user_id=new.id and i.expires_at>now() and p.status='active' and p.user_id<>new.id for share of p;
 if v_promoter is not null then
  insert into public.referral_customers(user_id,promoter_id,verified_at) values(new.id,v_promoter,new.email_confirmed_at) on conflict(user_id) do nothing;
 end if;
 delete from public.referral_intents where user_id=new.id;
 return new;
end $$;
drop trigger if exists referral_first_verification on auth.users;
create trigger referral_first_verification after insert or update of email_confirmed_at on auth.users for each row execute function public.referral_on_verified();

create or replace function public.referral_order_source()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_op='INSERT' then
  -- Ignore a supplied promoter. Covers ALL order creation RPCs, including both USDT networks.
  select promoter_id into new.referral_promoter_id from public.referral_customers where user_id=new.user_id;
 elsif new.referral_promoter_id is distinct from old.referral_promoter_id then
  raise exception 'IMMUTABLE_REFERRAL_SOURCE';
 end if;
 return new;
end $$;
drop trigger if exists referral_order_source on public.orders;
create trigger referral_order_source before insert or update on public.orders for each row execute function public.referral_order_source();

create or replace function public.referral_summary(p_promoter uuid,p_start timestamptz,p_end timestamptz)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object(
 'customers',(select count(*) from referral_customers where promoter_id=p_promoter),
 'newCustomers',(select count(*) from referral_customers where promoter_id=p_promoter and verified_at>=p_start and verified_at<p_end),
 'orderingCustomers',count(distinct user_id) filter(where created_at>=p_start and created_at<p_end),
 'orders',count(*) filter(where created_at>=p_start and created_at<p_end),
 'payingCustomers',count(distinct user_id) filter(where status='paid' and paid_at>=p_start and paid_at<p_end),
 'paidOrders',count(*) filter(where status='paid' and paid_at>=p_start and paid_at<p_end),
 'amountCents',coalesce(sum(amount_cents::bigint) filter(where status='paid' and paid_at>=p_start and paid_at<p_end),0)::text,
 'firstOrders',count(*) filter(where status='paid' and paid_at>=p_start and paid_at<p_end and not exists(
  select 1 from orders prior where prior.user_id=o.user_id and prior.status='paid' and (prior.paid_at,prior.id)<(o.paid_at,o.id))),
 'repeatOrders',count(*) filter(where status='paid' and paid_at>=p_start and paid_at<p_end and exists(
  select 1 from orders prior where prior.user_id=o.user_id and prior.status='paid' and (prior.paid_at,prior.id)<(o.paid_at,o.id)))
 ) from orders o where referral_promoter_id=p_promoter
$$;

create or replace function public.referral_report(p_promoter uuid,p_start timestamptz,p_end timestamptz,p_page integer default 1,p_kind text default 'orders',p_admin boolean default false)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb; rows_json jsonb; total bigint;
begin
 if p_page<1 or p_page>100000 or p_end<=p_start or p_end-p_start>interval '366 days' or p_kind not in ('orders','customers','audit') or (p_kind='audit' and not p_admin) then raise exception 'INVALID_REPORT'; end if;
 select jsonb_build_object('id',id,'code',code,'status',status,'createdAt',created_at) into result from referral_promoters where id=p_promoter;
 if result is null then raise exception 'NOT_ENABLED'; end if;
 if p_kind='orders' then
  -- Include either creation or payment in the interval; paidOutsideRange explains the differing totals.
  select count(*) into total from orders where referral_promoter_id=p_promoter and ((created_at>=p_start and created_at<p_end) or (status='paid' and paid_at>=p_start and paid_at<p_end));
  select coalesce(jsonb_agg(x.item order by x.created_at desc,x.id desc),'[]'::jsonb) into rows_json from (
   select o.id,o.created_at,jsonb_build_object('customer','客户-'||substr(replace(c.id::text,'-',''),1,12),'product',p.name,
    'createdAt',o.created_at,'paidAt',o.paid_at,'amountCents',o.amount_cents::text,
    'status',case when o.cancelled_at is not null then 'cancelled' else o.status end,
    'paidInRange',o.status='paid' and o.paid_at>=p_start and o.paid_at<p_end,
    'purchase',case when o.status<>'paid' then null when exists(select 1 from orders prior where prior.user_id=o.user_id and prior.status='paid' and (prior.paid_at,prior.id)<(o.paid_at,o.id)) then 'repeat' else 'first' end) item
   from orders o join products p on p.id=o.product_id join referral_customers c on c.user_id=o.user_id
   where o.referral_promoter_id=p_promoter and ((o.created_at>=p_start and o.created_at<p_end) or (o.status='paid' and o.paid_at>=p_start and o.paid_at<p_end))
   order by o.created_at desc,o.id desc limit 20 offset (p_page-1)*20
  ) x;
 elsif p_kind='customers' then
  select count(*) into total from referral_customers where promoter_id=p_promoter;
  select coalesce(jsonb_agg(x.item order by x.verified_at desc,x.id desc),'[]'::jsonb) into rows_json from (
   select c.id,c.verified_at,jsonb_build_object('customer','客户-'||substr(replace(c.id::text,'-',''),1,12),'verifiedAt',c.verified_at)
    || case when p_admin then jsonb_build_object('email',u.email) else '{}'::jsonb end item
   from referral_customers c join auth.users u on u.id=c.user_id where c.promoter_id=p_promoter
   order by c.verified_at desc,c.id desc limit 20 offset (p_page-1)*20
  ) x;
 else
  select count(*) into total from referral_audit where promoter_id=p_promoter;
  select coalesce(jsonb_agg(x.item order by x.created_at desc,x.id desc),'[]'::jsonb) into rows_json from (
   select a.id,a.created_at,jsonb_build_object('action',a.action,'actor',u.email,'createdAt',a.created_at,'previous',a.previous_status,'status',a.new_status) item
   from referral_audit a join auth.users u on u.id=a.actor_id where a.promoter_id=p_promoter order by a.created_at desc,a.id desc limit 20 offset (p_page-1)*20
  ) x;
 end if;
 return jsonb_build_object('promoter',result,'summary',referral_summary(p_promoter,p_start,p_end),'rows',rows_json,'total',total,'page',p_page,'pageSize',20,'kind',p_kind);
end $$;

create or replace function public.referral_admin_list(p_query text,p_start timestamptz,p_end timestamptz,p_page integer default 1,p_search boolean default false)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb; total bigint;
begin
 if p_page<1 or p_page>100000 or length(p_query)>200 or p_end<=p_start or p_end-p_start>interval '366 days' then raise exception 'INVALID_REPORT'; end if;
 if p_search then
  select count(*) into total from auth.users u where u.email_confirmed_at is not null and position(lower(p_query) in lower(u.email))>0;
  select coalesce(jsonb_agg(x.item),'[]'::jsonb) into result from (
   select jsonb_build_object('userId',u.id,'email',u.email,'id',p.id,'status',p.status,'code',p.code) item
   from auth.users u left join referral_promoters p on p.user_id=u.id where u.email_confirmed_at is not null and position(lower(p_query) in lower(u.email))>0
   order by u.created_at desc,u.id desc limit 20 offset (p_page-1)*20) x;
 else
  select count(*) into total from referral_promoters p join auth.users u on u.id=p.user_id where position(lower(p_query) in lower(u.email))>0 or position(lower(p_query) in p.code)>0;
  select coalesce(jsonb_agg(x.item),'[]'::jsonb) into result from (
   select jsonb_build_object('id',p.id,'userId',p.user_id,'email',u.email,'code',p.code,'status',p.status,'summary',referral_summary(p.id,p_start,p_end)) item
   from referral_promoters p join auth.users u on u.id=p.user_id where position(lower(p_query) in lower(u.email))>0 or position(lower(p_query) in p.code)>0
   order by p.created_at desc,p.id desc limit 20 offset (p_page-1)*20) x;
 end if;
 return jsonb_build_object('rows',result,'total',total,'page',p_page,'pageSize',20);
end $$;

-- Freeze the fact that pre-existing verified accounts are old accounts. This is NOT attribution.
insert into public.referral_verifications(user_id,verified_at)
select id,email_confirmed_at from auth.users where email_confirmed_at is not null
on conflict(user_id) do nothing;

-- No browser role may read or write referral business tables or invoke privileged functions.
do $$ declare t text; f record; begin
 foreach t in array array['referral_promoters','referral_audit','referral_intents','referral_customers','referral_verifications'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to service_role',t);
  execute format('revoke insert,update,delete on public.%I from service_role',t);
 end loop;
 for f in select oid::regprocedure as sig from pg_proc where pronamespace='public'::regnamespace and proname in ('referral_set_promoter','referral_stage','referral_on_verified','referral_order_source','referral_summary','referral_report','referral_admin_list') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.sig);
  execute format('grant execute on function %s to service_role',f.sig);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
