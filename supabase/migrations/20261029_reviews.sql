begin;
create table public.shop_reviews (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id),
 nickname text not null check(char_length(nickname) between 1 and 20),
 body text not null check(char_length(body) between 5 and 500),
 created_at timestamptz not null default clock_timestamp(),
 campaign text not null default 'black-friday-2026' check(campaign = 'black-friday-2026'),
 eligible boolean generated always as (created_at < timestamptz '2026-11-28 00:00:00+08') stored,
 hidden boolean not null default false,
 moderation_reason text,
 moderated_at timestamptz,
 moderated_by uuid references auth.users(id)
);
create index shop_reviews_public_date on public.shop_reviews(created_at desc, id desc) where not hidden;
alter table public.shop_reviews enable row level security;
revoke all on public.shop_reviews from anon, authenticated;
grant select, insert, update on public.shop_reviews to service_role;
comment on table public.shop_reviews is 'One review per registered account. Visibility moderation does not change campaign eligibility. Never expose user_id publicly.';
commit;
