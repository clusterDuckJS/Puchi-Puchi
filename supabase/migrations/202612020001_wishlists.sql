create table if not exists public.wishlists (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint wishlists_pkey primary key (id),
  constraint wishlists_user_product_unique unique (user_id, product_id)
);

create index if not exists wishlists_user_id_created_at_idx
  on public.wishlists (user_id, created_at desc);

alter table public.wishlists enable row level security;

drop policy if exists "Users can read their wishlist" on public.wishlists;
create policy "Users can read their wishlist"
on public.wishlists
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can add to their wishlist" on public.wishlists;
create policy "Users can add to their wishlist"
on public.wishlists
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.products
    where products.id = wishlists.product_id
      and products.is_active = true
  )
);

drop policy if exists "Users can remove from their wishlist" on public.wishlists;
create policy "Users can remove from their wishlist"
on public.wishlists
for delete
to authenticated
using (auth.uid() = user_id);

notify pgrst, 'reload schema';
