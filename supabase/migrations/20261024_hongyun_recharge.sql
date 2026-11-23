-- New fulfillment records only. Does not modify existing order/payment/card functions.
begin;
create table public.recharge_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id),
  user_id uuid not null references auth.users(id),
  card_id uuid not null unique references public.cards(id),
  card_hash text not null unique check (card_hash ~ '^[a-f0-9]{64}$'),
  payload_hash text not null check (payload_hash ~ '^[a-f0-9]{64}$'),
  provider_order_id text not null unique,
  product text not null check (product in ('chatgpt_card','chatgpt_ios')),
  account_email text not null check (length(account_email) between 3 and 254),
  state text not null default 'submitting' check (state in ('submitting','pending','processing','unknown','retryable','blocked','succeeded','failed')),
  confirmed boolean not null default false,
  message text not null default '充值已登记，正在提交',
  request_id text,
  http_status integer,
  error_code text,
  post_count integer not null default 1,
  poll_count integer not null default 0,
  next_poll_at timestamptz not null default (now() + interval '45 seconds'),
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint confirmed_terminal check (confirmed = (state in ('succeeded','failed')))
);
create index recharge_orders_user_created on public.recharge_orders(user_id,created_at desc);
alter table public.recharge_orders enable row level security;
revoke all on public.recharge_orders from public, anon, authenticated;
grant select, update on public.recharge_orders to service_role;

-- Persist the business id BEFORE sending anything to the supplier. The order row lock
-- serializes tabs/processes; global card hash uniqueness prevents duplicate inventory copies.
create function public.recharge_begin(p_order_id uuid, p_user_id uuid, p_card_id uuid,
  p_card_hash text, p_payload_hash text, p_product text, p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders; r public.recharge_orders; token uuid := gen_random_uuid();
begin
  select * into o from public.orders where id=p_order_id and user_id=p_user_id for update;
  if not found or o.status <> 'paid' or o.card_id is distinct from p_card_id then
    raise exception 'RECHARGE_ORDER_NOT_ELIGIBLE';
  end if;
  if not exists(select 1 from public.cards where id=p_card_id and order_id=o.id and status='sold') then
    raise exception 'RECHARGE_CARD_NOT_DELIVERED';
  end if;
  select * into r from public.recharge_orders where order_id=o.id for update;
  if found then
    if r.payload_hash <> p_payload_hash or r.card_hash <> p_card_hash or r.product <> p_product or r.account_email <> p_email then
      raise exception 'RECHARGE_CONTENT_CHANGED';
    end if;
    if r.state='retryable' and r.next_poll_at <= now() and r.post_count < 3
      and r.created_at + interval '5 minutes' > now() and coalesce(r.lease_until,now()) <= now() then
      update public.recharge_orders set state='submitting',post_count=post_count+1,
        lease_token=token,lease_until=now()+interval '40 seconds',next_poll_at=now()+interval '45 seconds',updated_at=now()
        where id=r.id returning * into r;
      return jsonb_build_object('action','submit','record',to_jsonb(r));
    end if;
    return jsonb_build_object('action','none','record',to_jsonb(r));
  end if;
  insert into public.recharge_orders(order_id,user_id,card_id,card_hash,payload_hash,provider_order_id,product,account_email,lease_token,lease_until)
    values(o.id,p_user_id,p_card_id,p_card_hash,p_payload_hash,'SJ-'||replace(o.id::text,'-',''),p_product,p_email,token,now()+interval '40 seconds') returning * into r;
  return jsonb_build_object('action','submit','record',to_jsonb(r));
end $$;

create function public.recharge_poll_claim(p_order_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.recharge_orders; token uuid := gen_random_uuid();
begin
  select * into r from public.recharge_orders where order_id=p_order_id and user_id=p_user_id for update;
  if not found then raise exception 'RECHARGE_NOT_FOUND'; end if;
  if r.state in ('succeeded','failed','blocked','retryable') or r.poll_count >= 20
    or r.created_at + interval '5 minutes' <= now() or r.next_poll_at > now() or r.lease_until > now() then
    return jsonb_build_object('action','none','record',to_jsonb(r));
  end if;
  update public.recharge_orders set poll_count=poll_count+1,lease_token=token,
    lease_until=now()+interval '40 seconds',next_poll_at=now()+interval '45 seconds',updated_at=now()
    where id=r.id returning * into r;
  return jsonb_build_object('action','poll','record',to_jsonb(r));
end $$;

revoke all on function public.recharge_begin(uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.recharge_poll_claim(uuid,uuid) from public,anon,authenticated;
grant execute on function public.recharge_begin(uuid,uuid,uuid,text,text,text,text) to service_role;
grant execute on function public.recharge_poll_claim(uuid,uuid) to service_role;
comment on table public.recharge_orders is 'Hongyun fulfillment ledger. Never store session, accessToken, raw supplier responses or plaintext CDK here.';
notify pgrst, 'reload schema';
commit;
