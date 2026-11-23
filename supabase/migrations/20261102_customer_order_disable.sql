-- Customer access revocation only. Does not refund money, delete records or restock cards.
begin;
set local lock_timeout = '5s';
alter table public.orders add column if not exists customer_disabled_at timestamptz;
alter table public.orders add column if not exists customer_disabled_reason text;

create or replace function public.check_order_customer_disable()
returns trigger language plpgsql security definer set search_path=public as $$
declare has_sms boolean;
begin
  if old.customer_disabled_at is null and new.customer_disabled_at is not null then
    if new.status <> 'paid' or nullif(btrim(new.customer_disabled_reason),'') is null then
      raise exception 'ORDER_DISABLE_REQUIRES_PAID_ORDER_AND_REASON';
    end if;
    -- Order row is already locked by UPDATE. Fulfillment inserts lock the same row.
    if exists(select 1 from public.recharge_orders where order_id=new.id) then
      raise exception 'ORDER_DISABLE_REQUIRES_RECHARGE_REVIEW';
    end if;
    if to_regclass('public.sms_sessions') is not null then
      execute 'select exists(select 1 from public.sms_sessions where id=$1)' into has_sms using new.id;
      if has_sms then raise exception 'ORDER_DISABLE_REQUIRES_SMS_REVIEW'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger orders_customer_disable_guard before update of customer_disabled_at on public.orders
for each row execute function public.check_order_customer_disable();

create or replace function public.guard_disabled_order_fulfillment()
returns trigger language plpgsql security definer set search_path=public as $$
declare disabled timestamptz; target uuid;
begin
  target := (to_jsonb(new)->>TG_ARGV[0])::uuid;
  select customer_disabled_at into disabled from public.orders where id=target for update;
  if disabled is not null then raise exception 'ORDER_CUSTOMER_DISABLED'; end if;
  return new;
end $$;
create trigger recharge_customer_access_guard before insert or update on public.recharge_orders
for each row execute function public.guard_disabled_order_fulfillment('order_id');
do $$ begin
  if to_regclass('public.sms_sessions') is not null then
    execute 'create trigger sms_customer_access_guard before insert or update on public.sms_sessions for each row execute function public.guard_disabled_order_fulfillment(''id'')';
  end if;
end $$;

create or replace function public.disable_order_customer(p_trade_order_id text,p_reason text)
returns uuid language plpgsql security definer set search_path=public as $$
declare o public.orders;
begin
  if nullif(btrim(p_reason),'') is null or length(p_reason)>500 then raise exception 'INVALID_REASON'; end if;
  select * into o from public.orders where trade_order_id=p_trade_order_id for update;
  if not found or o.status<>'paid' then raise exception 'PAID_ORDER_NOT_FOUND'; end if;
  if o.customer_disabled_at is not null then return o.id; end if;
  update public.orders set customer_disabled_at=now(),customer_disabled_reason=btrim(p_reason) where id=o.id;
  return o.id;
end $$;
revoke all on function public.disable_order_customer(text,text) from public,anon,authenticated;
grant execute on function public.disable_order_customer(text,text) to service_role;
revoke all on function public.check_order_customer_disable() from public,anon,authenticated;
revoke all on function public.guard_disabled_order_fulfillment() from public,anon,authenticated;
comment on column public.orders.customer_disabled_at is 'Customer access disabled; payment status and card binding retained. Not proof of refund.';
notify pgrst,'reload schema';
commit;
