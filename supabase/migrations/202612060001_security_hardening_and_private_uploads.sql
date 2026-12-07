-- Harden profile roles against self-escalation
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'customer';
    return new;
  end if;

  if tg_op = 'UPDATE' and new.role is distinct from old.role then
    raise exception 'Only administrators can change user roles.';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_role_before_write on public.profiles;
create trigger protect_profile_role_before_write
before insert or update on public.profiles
for each row
execute function public.protect_profile_role();

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
on public.profiles
for select
to authenticated
using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
on public.profiles
for insert
to authenticated
with check (
  auth.uid() = id
  and (role is null or role = 'customer')
);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- Lock down SECURITY DEFINER RPC functions
create or replace function public.deduct_order_stock(target_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  order_inventory_deducted_at timestamptz;
begin
  if auth.role() <> 'service_role' and not public.is_admin() then
    raise exception 'Forbidden';
  end if;

  select inventory_deducted_at
  into order_inventory_deducted_at
  from public.orders
  where id = target_order_id
  for update;

  if order_inventory_deducted_at is not null then
    return;
  end if;

  update public.product_variants
  set stock = greatest(coalesce(product_variants.stock, 0) - item_totals.quantity, 0)
  from (
    select variant_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = target_order_id
      and variant_id is not null
    group by variant_id
  ) as item_totals
  where product_variants.id = item_totals.variant_id;

  update public.orders
  set inventory_deducted_at = now()
  where id = target_order_id;
end;
$$;

create or replace function public.restore_order_stock(target_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  order_inventory_deducted_at timestamptz;
begin
  if auth.role() <> 'service_role' and not public.is_admin() then
    raise exception 'Forbidden';
  end if;

  select inventory_deducted_at
  into order_inventory_deducted_at
  from public.orders
  where id = target_order_id
  for update;

  if order_inventory_deducted_at is null then
    return;
  end if;

  update public.product_variants
  set stock = coalesce(product_variants.stock, 0) + item_totals.quantity
  from (
    select variant_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = target_order_id
      and variant_id is not null
    group by variant_id
  ) as item_totals
  where product_variants.id = item_totals.variant_id;

  update public.orders
  set inventory_deducted_at = null
  where id = target_order_id;
end;
$$;

revoke all on function public.assign_order_number(uuid) from public, anon, authenticated;
grant execute on function public.assign_order_number(uuid) to service_role;

revoke all on function public.deduct_order_stock(uuid) from public, anon;
grant execute on function public.deduct_order_stock(uuid) to authenticated, service_role;

revoke all on function public.restore_order_stock(uuid) from public, anon;
grant execute on function public.restore_order_stock(uuid) to authenticated, service_role;

-- Fix mutable search_path on slug helper functions
alter function public.slugify_product_name(text) set search_path = public;
alter function public.assign_product_slug() set search_path = public;

-- Remove anon table-level grants on private customer tables (fixes GraphQL schema exposure)
revoke all on table
  public.orders,
  public.order_items,
  public.custom_uploads,
  public.user_addresses,
  public.profiles
from anon;

-- Make customer reference uploads private and allow admin reads via RLS + signed URLs
update storage.buckets
set public = false
where id = 'custom-uploads';

drop policy if exists "Admins can read all custom references" on storage.objects;
create policy "Admins can read all custom references"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'custom-uploads'
  and public.is_admin()
);

notify pgrst, 'reload schema';
