-- One inventory card per order, and reciprocal links to the same product.
-- Deferred foreign keys allow reserve/deliver/cancel RPCs to update both rows atomically.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.orders, public.cards in share row exclusive mode;

do $$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.orders'::regclass and conname='orders_card_id_unique') then
    alter table public.orders add constraint orders_card_id_unique unique(card_id);
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.cards'::regclass and conname='cards_order_id_unique') then
    alter table public.cards add constraint cards_order_id_unique unique(order_id);
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.orders'::regclass and conname='orders_card_binding_key') then
    alter table public.orders add constraint orders_card_binding_key unique(id,card_id,product_id);
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.cards'::regclass and conname='cards_order_binding_key') then
    alter table public.cards add constraint cards_order_binding_key unique(order_id,id,product_id);
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.orders'::regclass and conname='orders_card_binding_fk') then
    alter table public.orders add constraint orders_card_binding_fk
      foreign key(id,card_id,product_id) references public.cards(order_id,id,product_id)
      deferrable initially deferred;
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.cards'::regclass and conname='cards_order_binding_fk') then
    alter table public.cards add constraint cards_order_binding_fk
      foreign key(order_id,id,product_id) references public.orders(id,card_id,product_id)
      deferrable initially deferred;
  end if;
end;
$$;

-- Existing rows are validated when each constraint is added. Inconsistent data aborts
-- the transaction; never silently reassign a customer's card to repair an old record.
notify pgrst, 'reload schema';
commit;
