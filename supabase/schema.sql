-- ┌─────────────────────────────────────────────────────────────┐
-- │ 发卡小店 — Supabase schema                                     │
-- │ Run this whole file in the Supabase SQL Editor (one click).   │
-- └─────────────────────────────────────────────────────────────┘

create extension if not exists pgcrypto;

-- ── Tables ──────────────────────────────────────────────────────

create table if not exists products (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text,
  usage_notes text,                                      -- 使用教程/说明（订单页展示，后台编辑）
  image_url   text,                                      -- 商品图片链接（前台卡片封面）
  price_cents integer not null check (price_cents >= 0), -- 价格（分）
  is_active   boolean not null default true,             -- 是否上架
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists cards (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  secret     text not null,                                -- 卡密内容
  status     text not null default 'unsold' check (status in ('unsold','reserved','sold')), -- 未售/已预占/已售
  order_id   uuid,
  sold_at    timestamptz,
  created_at timestamptz not null default now()
);

-- 教程卡片（后台维护，首页「相关教程说明」卡片）。每张卡片指向一个外部链接
-- （如飞书文档），用户点卡片直接跳转到外链查看教程。
create table if not exists articles (
  id           uuid primary key default gen_random_uuid(),
  tag          text not null default '教程',          -- 分类标签（卡片上显示）
  title        text not null,
  summary      text not null default '',              -- 卡片摘要
  link_url     text not null default '',              -- 教程外链（飞书等）
  is_published boolean not null default false,        -- 草稿默认不公开
  sort_order   integer not null default 0,            -- 小在前
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- 兼容旧结构（若曾建过带 slug/content 的版本）：补 link_url，放开 slug 非空约束。
alter table articles add column if not exists link_url text not null default '';
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_name = 'articles' and column_name = 'slug') then
    alter table articles alter column slug drop not null;
  end if;
end $$;

create table if not exists orders (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references products(id),
  trade_order_id text not null unique,                     -- 我方订单号（发给虎皮椒）
  amount_cents   integer not null,
  status         text not null default 'pending' check (status in ('pending','paid','expired')), -- 待支付/已支付/已过期
  card_id        uuid references cards(id),                -- 预占/发出的卡密
  user_id        uuid references auth.users(id) on delete set null, -- 下单买家
  email          text,                                     -- 下单买家邮箱（冗余，便于展示/找回）
  pay_code       text,                                     -- 虎皮椒返回的 weixin:// 支付码（自建收银台用）
  expires_at     timestamptz,                              -- 待支付超时时间（默认下单 +20min）
  contact        text,
  paid_at        timestamptz,
  feishu_paid_notice_claimed_at timestamptz,
  feishu_paid_notice_sent_at timestamptz,
  created_at     timestamptz not null default now()
);

-- 机器人事件幂等记录：飞书/Telegram 可能重复推送同一条消息。
create table if not exists bot_events (
  provider   text not null check (provider in ('feishu','telegram')),
  message_id text not null,
  event_id   text,
  status     text not null default 'processing'
             check (status in ('processing','completed','failed')),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (provider, message_id)
);

-- 商品改价审计：飞书远程改价必须与实际更新在同一事务内留下旧值、新值和消息来源。
create table if not exists product_price_audit (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references products(id) on delete restrict,
  old_price_cents integer not null check (old_price_cents >= 0),
  new_price_cents integer not null check (new_price_cents >= 0),
  source          text not null default 'feishu' check (source in ('feishu', 'admin')),
  actor_ref       text not null,
  message_id      text not null,
  created_at      timestamptz not null default now(),
  unique (source, message_id)
);

-- 兼容已存在的表：补列、放宽 status 取值（幂等）。
alter table products add column if not exists usage_notes text;
alter table products add column if not exists image_url text;
alter table products add column if not exists soldout_alerted_at timestamptz; -- 「售罄补货」提醒去重（进货时清空）
alter table products add column if not exists contact_only boolean not null default false; -- 联系客服购买（不走自动发卡，前台不置灰、显示联系按钮）
alter table orders add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table orders add column if not exists email text;
alter table orders add column if not exists pay_code text;
alter table orders add column if not exists expires_at timestamptz;
alter table orders add column if not exists feishu_paid_notice_claimed_at timestamptz;
alter table orders add column if not exists feishu_paid_notice_sent_at timestamptz;
alter table orders add column if not exists stock_alerted_at timestamptz; -- 「已付但缺货」告警去重标记
alter table orders add column if not exists ip text; -- 下单来源 IP（限流：同 IP 未付订单上限）

alter table cards  drop constraint if exists cards_status_check;
alter table cards  add  constraint cards_status_check  check (status in ('unsold','reserved','sold'));
alter table orders drop constraint if exists orders_status_check;
alter table orders add  constraint orders_status_check check (status in ('pending','paid','expired'));

create index if not exists idx_cards_product_status on cards (product_id, status);
create index if not exists idx_articles_published on articles (is_published, sort_order, created_at);
create index if not exists idx_orders_created on orders (created_at desc);
create index if not exists idx_orders_paid_product on orders (product_id) where status = 'paid';
create index if not exists idx_orders_user on orders (user_id, created_at desc);
create index if not exists idx_orders_ip_pending on orders (ip) where status = 'pending'; -- 限流查询用
create index if not exists idx_bot_events_created on bot_events (created_at);
create index if not exists idx_product_price_audit_product_created
  on product_price_audit (product_id, created_at desc);

-- ── 原子补货：同商品历史上出现过的卡密永不重复导入 ────────────────
-- 线上可能已有重复的已售历史记录，不能直接补普通 UNIQUE 约束；按商品加事务级
-- advisory lock 后执行 NOT EXISTS，可在不破坏历史订单的前提下阻止未来重复。
create or replace function add_cards_unique(
  p_product_id uuid,
  p_secrets    text[]
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_product_id::text, 0));

  with cleaned as (
    select distinct btrim(secret) as secret
    from unnest(p_secrets) as input(secret)
    where btrim(secret) <> ''
  ), inserted as (
    insert into cards (product_id, secret)
    select p_product_id, cleaned.secret
    from cleaned
    where not exists (
      select 1
      from cards existing
      where existing.product_id = p_product_id
        and existing.secret = cleaned.secret
    )
    returning 1
  )
  select count(*) into v_count from inserted;

  return v_count;
end;
$$;

-- ── 飞书远程改价：商品更新与审计同一事务完成 ────────────────────
create or replace function update_product_price_from_bot(
  p_product_id      uuid,
  p_new_price_cents integer,
  p_message_id      text,
  p_actor_ref       text
)
returns table (
  product_name     text,
  old_price_cents  integer,
  new_price_cents  integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name      text;
  v_old_price integer;
begin
  if p_new_price_cents < 0 or p_new_price_cents > 10000000 then
    raise exception 'price out of range';
  end if;
  if btrim(coalesce(p_message_id, '')) = '' or btrim(coalesce(p_actor_ref, '')) = '' then
    raise exception 'audit context required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_product_id::text, 1));

  select name, price_cents into v_name, v_old_price
  from products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'product not found';
  end if;

  if v_old_price <> p_new_price_cents then
    update products
    set price_cents = p_new_price_cents
    where id = p_product_id;

    insert into product_price_audit (
      product_id, old_price_cents, new_price_cents,
      source, actor_ref, message_id
    ) values (
      p_product_id, v_old_price, p_new_price_cents,
      'feishu', p_actor_ref, p_message_id
    );
  end if;

  return query
  select v_name, v_old_price, p_new_price_cents;
end;
$$;

-- ── 飞书支付成功通知：仅 paid 订单可被认领，并发/重复回调只放行一个 ──
create or replace function claim_feishu_paid_notice(p_trade_order_id text)
returns table (
  order_id       uuid,
  trade_order_id text,
  email          text,
  amount_cents   integer,
  paid_at        timestamptz,
  product_name   text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with claimed as (
    update orders o
    set feishu_paid_notice_claimed_at = now()
    where o.trade_order_id = p_trade_order_id
      and o.status = 'paid'
      and o.feishu_paid_notice_sent_at is null
      and (
        o.feishu_paid_notice_claimed_at is null
        or o.feishu_paid_notice_claimed_at < now() - interval '5 minutes'
      )
    returning o.id, o.trade_order_id, o.email, o.amount_cents,
              o.paid_at, o.product_id
  )
  select c.id, c.trade_order_id, c.email, c.amount_cents,
         coalesce(c.paid_at, now()), p.name
  from claimed c
  join products p on p.id = c.product_id;
end;
$$;

-- ── 下单即预占：原子取一张未售卡，建 pending 订单并锁定该卡 ──────
-- 返回新订单 id；无库存返回 null（调用方据此报缺货）。库存随之 -1。
create or replace function create_order_reserved(
  p_product_id     uuid,
  p_trade_order_id text,
  p_amount_cents   integer,
  p_user_id        uuid,
  p_email          text,
  p_expires_at     timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card_id  uuid;
  v_order_id uuid;
begin
  -- 并发安全地取一张未售卡
  select id into v_card_id
  from cards
  where product_id = p_product_id and status = 'unsold'
  order by created_at
  for update skip locked
  limit 1;

  if v_card_id is null then
    return null; -- 缺货
  end if;

  insert into orders (product_id, trade_order_id, amount_cents, status,
                      card_id, user_id, email, expires_at)
  values (p_product_id, p_trade_order_id, p_amount_cents, 'pending',
          v_card_id, p_user_id, p_email, p_expires_at)
  returning id into v_order_id;

  update cards set status = 'reserved', order_id = v_order_id where id = v_card_id;
  return v_order_id;
end;
$$;

-- ── 取消未支付订单：释放预占卡 + 删除订单（虎皮椒下单失败时回滚）──
create or replace function cancel_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card_id uuid;
begin
  select card_id into v_card_id from orders
  where id = p_order_id and status = 'pending' for update;
  if v_card_id is not null then
    update cards set status = 'unsold', order_id = null
    where id = v_card_id and status = 'reserved';
  end if;
  delete from orders where id = p_order_id and status = 'pending';
end;
$$;

-- ── 过期清理：把超时未付的 pending 订单标记 expired，并释放其预占卡 ──
-- 机会式调用（下单时 / 后台加载 / 买家轮询自己的订单时）。返回过期条数。
create or replace function expire_stale_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  -- 先把这些订单预占的卡放回库存
  update cards c
    set status = 'unsold', order_id = null
  from orders o
  where c.order_id = o.id
    and c.status = 'reserved'
    and o.status = 'pending'
    and o.expires_at is not null
    and o.expires_at < now();

  -- 再把订单标记为已过期，并清掉 card_id
  with expired as (
    update orders
      set status = 'expired', card_id = null
    where status = 'pending'
      and expires_at is not null
      and expires_at < now()
    returning 1
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;

-- ── Atomic delivery: 付款回调时发卡（优先用预占卡，过期已释放则现取）──
-- Idempotent: 重复回调返回已发卡密；过期后付款仍按已付处理并尽量发卡。
create or replace function deliver_order(p_trade_order_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order   orders%rowtype;
  v_card_id uuid;
  v_secret  text;
begin
  select * into v_order from orders where trade_order_id = p_trade_order_id for update;
  if not found then
    return null;
  end if;

  -- 已发卡：幂等返回原卡密
  if v_order.status = 'paid' and v_order.card_id is not null then
    select secret into v_secret from cards where id = v_order.card_id;
    return v_secret;
  end if;

  -- 有预占卡：直接标记售出 + 订单已付
  if v_order.card_id is not null then
    update cards set status = 'sold', sold_at = coalesce(sold_at, now())
      where id = v_order.card_id and order_id = v_order.id;
    select secret into v_secret from cards where id = v_order.card_id;
    update orders set status = 'paid', paid_at = now() where id = v_order.id;
    return v_secret;
  end if;

  -- 无预占卡（如已过期被释放）：现取一张未售卡（并发安全）
  select id, secret into v_card_id, v_secret
  from cards
  where product_id = v_order.product_id and status = 'unsold'
  order by created_at
  for update skip locked
  limit 1;

  if v_card_id is null then
    update orders set status = 'paid', paid_at = now() where id = v_order.id; -- 已付但缺货，待人工
    return null;
  end if;

  update cards  set status = 'sold', order_id = v_order.id, sold_at = now() where id = v_card_id;
  update orders set status = 'paid', card_id = v_card_id, paid_at = now() where id = v_order.id;
  return v_secret;
end;
$$;

-- ── Views ───────────────────────────────────────────────────────

-- Public, safe view for the landing page (no secrets). Runs as owner so it
-- can count cards without exposing the cards table to anon.
-- ⚠️ image_url 必须排在 stock 之后：线上视图是按此列序建的，
--    create or replace 只允许在末尾追加列，改中间顺序会报错。
create or replace view public_products
with (security_invoker = false) as
select
  p.id, p.name, p.description, p.price_cents, p.sort_order,
  (select count(*) from cards c where c.product_id = p.id and c.status = 'unsold') as stock,
  p.image_url,
  p.contact_only,
  (select count(*) from orders o where o.product_id = p.id and o.status = 'paid') as sold_count
from products p
where p.is_active = true
order by p.sort_order, p.created_at;

-- Admin view with stock + sold counts (read via service role only).
-- drop + create（而非 create or replace）：日后给 products 增列时，新列经 p.*
-- 会落在 stock 列的位置上，create or replace 会因"列改名"报错；重建可绕开。
drop view if exists product_stock;
create view product_stock
with (security_invoker = false) as
select
  p.*,
  (select count(*) from cards c where c.product_id = p.id and c.status = 'unsold') as stock,
  (select count(*) from cards c where c.product_id = p.id and c.status = 'sold')   as sold
from products p;

-- ── RLS ─────────────────────────────────────────────────────────
-- All writes go through the service role (server-side), which bypasses RLS.
-- Enabling RLS with no anon policies keeps cards/orders private.
alter table products enable row level security;
alter table cards    enable row level security;
alter table orders   enable row level security;
alter table articles enable row level security; -- 文章读写全走 service_role（服务端渲染/后台）
alter table bot_events enable row level security;
alter table product_price_audit enable row level security;

-- (no anon policies on cards/orders — they stay private)

-- 匿名端只开放不含卡密的商品视图；所有 SECURITY DEFINER 函数仅服务端可调。
grant select on public_products to anon, authenticated;
-- SECURITY DEFINER 函数默认可能允许 PUBLIC 执行；显式收紧为仅 service_role，
-- 防止匿名调用取消订单、发卡或批量写库存。
revoke execute on function create_order_reserved(uuid, text, integer, uuid, text, timestamptz) from public, anon, authenticated;
revoke execute on function cancel_order(uuid) from public, anon, authenticated;
revoke execute on function expire_stale_orders() from public, anon, authenticated;
revoke execute on function deliver_order(text) from public, anon, authenticated;
revoke execute on function add_cards_unique(uuid, text[]) from public, anon, authenticated;
revoke execute on function update_product_price_from_bot(uuid, integer, text, text) from public, anon, authenticated;
revoke execute on function claim_feishu_paid_notice(text) from public, anon, authenticated;

grant execute on function create_order_reserved(uuid, text, integer, uuid, text, timestamptz) to service_role;
grant execute on function cancel_order(uuid) to service_role;
grant execute on function expire_stale_orders() to service_role;
grant execute on function deliver_order(text) to service_role;
grant execute on function add_cards_unique(uuid, text[]) to service_role;
grant execute on function update_product_price_from_bot(uuid, integer, text, text) to service_role;
grant execute on function claim_feishu_paid_notice(text) to service_role;

-- ── service_role 授权 ────────────────────────────────────────────
-- 服务端（后台/下单/回调）全程用 service_role 读写 cards/orders/products，
-- RLS 对它不生效，这是 Supabase 的标准模型。
--
-- ⚠️ 通过 Supabase SQL Editor 运行本文件时，平台会自动把表权限授予
-- service_role，下面这段是冗余且无害的；但如果你用「数据库直连」
-- （psql / 连接串）建表，则不会触发那套自动授权，service_role 会缺权限
-- 导致后台报 "permission denied for table orders"。这段保证两种方式都能用。
grant usage on schema public to anon, authenticated, service_role;

grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

-- 让今后新建的表/序列/函数也自动授权给 service_role，避免再次踩坑。
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on functions to service_role;

-- 并发下单限额（与 20260929_atomic_order_limits.sql 保持同步）
-- 在 Supabase SQL Editor 执行。只增加下单函数，不修改现有订单或卡密。
begin;

create or replace function public.create_order_reserved_limited(
  p_product_id uuid,
  p_trade_order_id text,
  p_amount_cents integer,
  p_user_id uuid,
  p_email text,
  p_expires_at timestamptz,
  p_ip text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_count integer;
begin
  if p_user_id is null then
    raise exception 'ORDER_USER_REQUIRED';
  end if;

  -- 同 IP、同账号的请求依次执行；锁一直持有到预占库存和记录 IP 的事务结束。
  if p_ip is not null then
    perform pg_advisory_xact_lock(hashtextextended('order-ip:' || p_ip, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('order-user:' || p_user_id::text, 0));

  select count(*) into v_count from orders
  where user_id = p_user_id and status = 'pending';
  if v_count >= 3 then
    raise exception 'ORDER_LIMIT_PENDING';
  end if;

  if p_ip is not null then
    select count(*) into v_count from orders
    where ip = p_ip and status = 'pending';
    if v_count >= 6 then
      raise exception 'ORDER_LIMIT_IP';
    end if;
  end if;

  select count(*) into v_count from orders
  where user_id = p_user_id and created_at >= now() - interval '1 hour';
  if v_count >= 10 then
    raise exception 'ORDER_LIMIT_HOURLY';
  end if;

  v_order_id := create_order_reserved(
    p_product_id, p_trade_order_id, p_amount_cents,
    p_user_id, p_email, p_expires_at
  );
  if v_order_id is not null then
    update orders set ip = p_ip where id = v_order_id;
  end if;
  return v_order_id;
end;
$$;

revoke execute on function public.create_order_reserved_limited(uuid, text, integer, uuid, text, timestamptz, text)
from public, anon, authenticated;
grant execute on function public.create_order_reserved_limited(uuid, text, integer, uuid, text, timestamptz, text)
to service_role;

notify pgrst, 'reload schema';
commit;
