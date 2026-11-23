-- Additive migration. Requires atomic order limits, BEP20 and TRC20 migrations.
-- Existing orders, payment settlement functions and inventory are preserved.
begin;
create table public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{3,31}$'),
  kind text not null check (kind in ('fixed','percent')),
  value integer not null check (value > 0 and value <= 100000000 and (kind <> 'percent' or value < 100)),
  min_amount_cents integer not null default 0 check (min_amount_cents between 0 and 100000000),
  product_id uuid references public.products(id),
  starts_at timestamptz,
  ends_at timestamptz,
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create table public.order_discounts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  coupon_id uuid not null references public.discount_codes(id),
  code text not null,
  original_amount_cents integer not null,
  discount_cents integer not null check (discount_cents > 0),
  amount_cents integer not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  check (original_amount_cents = discount_cents + amount_cents)
);
create index order_discounts_coupon on public.order_discounts(coupon_id);
alter table public.discount_codes enable row level security;
alter table public.order_discounts enable row level security;
revoke all on public.discount_codes, public.order_discounts from public, anon, authenticated;
grant all on public.discount_codes, public.order_discounts to service_role;

-- Locks survive until the enclosing order transaction finishes. Code/rule edits cannot
-- race a reservation; the browser's preview amount is only an assertion, never a price.
create function public.coupon_quote(p_code text, p_product_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c discount_codes%rowtype; p products%rowtype; d integer;
begin
  select * into p from products where id=p_product_id for share;
  if not found or not p.is_active or p.contact_only or p.price_cents <= 0 then
    raise exception 'PRODUCT_CHANGED';
  end if;
  select * into c from discount_codes where code=upper(trim(p_code)) for share;
  if not found or not c.enabled then raise exception 'COUPON_INVALID'; end if;
  if c.starts_at > now() then raise exception 'COUPON_NOT_STARTED'; end if;
  if c.ends_at <= now() then raise exception 'COUPON_EXPIRED'; end if;
  if c.product_id is not null and c.product_id <> p.id then raise exception 'COUPON_PRODUCT'; end if;
  if p.price_cents < c.min_amount_cents then raise exception 'COUPON_MINIMUM'; end if;
  d := least(p.price_cents-1, case when c.kind='fixed' then c.value
    else floor(p.price_cents::numeric*c.value/100)::integer end);
  if d <= 0 then raise exception 'COUPON_NO_DISCOUNT'; end if;
  return jsonb_build_object('couponId',c.id,'code',c.code,'originalAmountCents',p.price_cents,
    'discountCents',d,'amountCents',p.price_cents-d);
end; $$;

create function public.create_coupon_order(
  p_code text, p_product_id uuid, p_expected_amount_cents integer,
  p_trade_order_id text, p_user_id uuid, p_email text, p_ip text,
  p_payment_method text default 'wechat', p_recipient text default null,
  p_rate_cny numeric default null, p_rate_fetched_at timestamptz default null,
  p_start_block bigint default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare q jsonb; v_id uuid; v_price integer; v_base bigint; v_amount bigint;
  v_expiry timestamptz := now()+interval '20 minutes'; v_chain integer; v_token text; v_recipient text;
begin
  if p_payment_method is null or p_payment_method not in ('wechat','usdt_bep20','usdt_trc20') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;
  q := coupon_quote(p_code,p_product_id);
  v_price := (q->>'amountCents')::integer;
  if p_expected_amount_cents is distinct from v_price then raise exception 'COUPON_CHANGED'; end if;
  if p_payment_method <> 'wechat' then
    v_chain := case when p_payment_method='usdt_bep20' then 56 else 728126428 end;
    v_token := case when v_chain=56 then '0x55d398326f99059ff775485246999027b3197955' else 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' end;
    v_recipient := case when v_chain=56 then lower(p_recipient) else p_recipient end;
    if p_rate_cny is null or p_rate_cny not between 1 and 100
      or p_rate_fetched_at is null or p_rate_fetched_at < now()-interval '90 seconds'
      or p_rate_fetched_at > now()+interval '15 seconds'
      or p_start_block is null or p_start_block <= 0 or v_recipient is null
      or (v_chain=56 and v_recipient !~ '^0x[0-9a-f]{40}$')
      or (v_chain<>56 and v_recipient !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$') then
      raise exception 'INVALID_USDT_QUOTE';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('usdt:'||v_recipient,0));
    v_base := floor(v_price::numeric/p_rate_cny)::bigint*10000;
    select v_base+n into v_amount from generate_series(1,9999) n
      where not exists(select 1 from usdt_payments where recipient=v_recipient and amount_micros=v_base+n)
      order by random() limit 1;
    if v_amount is null then raise exception 'USDT_QUOTE_CAPACITY'; end if;
  end if;
  v_id := create_order_reserved_limited(p_product_id,p_trade_order_id,v_price,p_user_id,p_email,v_expiry,p_ip);
  if v_id is null then return null; end if;
  if p_payment_method <> 'wechat' then
    update orders set payment_method=p_payment_method where id=v_id;
    insert into usdt_payments(order_id,recipient,token,chain_id,amount_micros,rate_cny,
      rate_fetched_at,start_block,scanned_to,expires_at)
    values(v_id,v_recipient,v_token,v_chain,v_amount,p_rate_cny,p_rate_fetched_at,p_start_block,p_start_block,v_expiry);
  end if;
  insert into order_discounts(order_id,coupon_id,code,original_amount_cents,discount_cents,amount_cents)
    values(v_id,(q->>'couponId')::uuid,q->>'code',(q->>'originalAmountCents')::integer,(q->>'discountCents')::integer,v_price);
  return q || jsonb_build_object('orderId',v_id);
end; $$;

create function public.coupon_admin_list(p_page integer default 1)
returns jsonb language sql security definer set search_path=public as $$
  select jsonb_build_object('total',(select count(*) from discount_codes),'items',coalesce((
    select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id) from (
      select c.*, (select count(*) from order_discounts d join orders o on o.id=d.order_id
        where d.coupon_id=c.id and o.status='paid') as paid_uses,
      (select coalesce(sum(d.discount_cents),0) from order_discounts d join orders o on o.id=d.order_id
        where d.coupon_id=c.id and o.status='paid') as total_discount_cents
      from discount_codes c order by created_at desc,id limit 20 offset (greatest(1,least(p_page,100000))-1)*20
    ) r),'[]'::jsonb));
$$;
revoke execute on function public.coupon_quote(text,uuid) from public,anon,authenticated;
revoke execute on function public.create_coupon_order(text,uuid,integer,text,uuid,text,text,text,text,numeric,timestamptz,bigint) from public,anon,authenticated;
revoke execute on function public.coupon_admin_list(integer) from public,anon,authenticated;
grant execute on function public.coupon_quote(text,uuid) to service_role;
grant execute on function public.create_coupon_order(text,uuid,integer,text,uuid,text,text,text,text,numeric,timestamptz,bigint) to service_role;
grant execute on function public.coupon_admin_list(integer) to service_role;
notify pgrst,'reload schema';
commit;
