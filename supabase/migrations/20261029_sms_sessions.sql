begin;
create table public.sms_sessions (
 id uuid primary key references public.orders(id),
 user_id uuid not null references auth.users(id),
 card_id uuid not null unique references public.cards(id),
 card_hash text not null unique,
 view jsonb not null default '{}',
 operation jsonb,
 lease uuid,
 lease_until timestamptz,
 next_poll_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.sms_sessions enable row level security;
revoke all on public.sms_sessions from anon, authenticated;
grant all on public.sms_sessions to service_role;
create function public.sms_claim(p_order uuid,p_user uuid,p_card uuid,p_hash text,p_lease uuid,p_write boolean default false)
returns setof public.sms_sessions language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from orders o join cards c on c.id=o.card_id and c.order_id=o.id and c.product_id=o.product_id where o.id=p_order and o.user_id=p_user and o.status='paid' and o.card_id=p_card and c.status='sold' and o.product_id='76d9a615-54f0-4e41-b036-a178263e229a') then raise exception 'invalid SMS order'; end if;
 insert into sms_sessions(id,user_id,card_id,card_hash) values(p_order,p_user,p_card,p_hash) on conflict(id) do nothing;
 return query update sms_sessions set lease=p_lease,lease_until=now()+interval '60 seconds',updated_at=now()
 where id=p_order and user_id=p_user and card_id=p_card and card_hash=p_hash and (lease_until is null or lease_until<now()) and ((p_write and coalesce((view->>'retryAt')::numeric,0)<=extract(epoch from now())*1000) or next_poll_at is null or next_poll_at<=now()) returning *;
end; $$;
revoke all on function public.sms_claim(uuid,uuid,uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.sms_claim(uuid,uuid,uuid,text,uuid,boolean) to service_role;
commit;
