create table if not exists public.store_settings (
  id text primary key default 'default',
  custom_dispatch_working_days integer not null default 5,
  custom_monthly_order_limit integer not null default 20,
  custom_slots_override integer null,
  updated_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint store_settings_singleton_id check (id = 'default'),
  constraint store_settings_dispatch_days_check check (
    custom_dispatch_working_days >= 1 and custom_dispatch_working_days <= 60
  ),
  constraint store_settings_monthly_limit_check check (
    custom_monthly_order_limit >= 0 and custom_monthly_order_limit <= 1000
  ),
  constraint store_settings_slots_override_check check (
    custom_slots_override is null or (custom_slots_override >= 0 and custom_slots_override <= 1000)
  )
);

insert into public.store_settings (
  id,
  custom_dispatch_working_days,
  custom_monthly_order_limit,
  custom_slots_override
)
values ('default', 5, 20, null)
on conflict (id) do nothing;

alter table public.store_settings enable row level security;

drop policy if exists "Public can read store settings" on public.store_settings;
create policy "Public can read store settings"
on public.store_settings
for select
to anon, authenticated
using (true);

drop policy if exists "Admins can manage store settings" on public.store_settings;
create policy "Admins can manage store settings"
on public.store_settings
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create or replace function public.is_custom_product_record(
  is_custom boolean,
  category text,
  categories text[]
)
returns boolean
language sql
immutable
as $$
  select coalesce(is_custom, false)
    or lower(
      regexp_replace(
        coalesce(category, '') || ' ' || coalesce(array_to_string(categories, ' '), ''),
        '[^a-zA-Z0-9]',
        '',
        'g'
      )
    ) like '%madejustforyou%';
$$;

create or replace function public.get_custom_order_availability()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  dispatch_days integer := 5;
  monthly_limit integer := 20;
  slots_override integer := null;
  month_start timestamptz;
  orders_this_month integer := 0;
  remaining_slots integer := 20;
begin
  select
    coalesce(s.custom_dispatch_working_days, 5),
    coalesce(s.custom_monthly_order_limit, 20),
    s.custom_slots_override
  into
    dispatch_days,
    monthly_limit,
    slots_override
  from public.store_settings as s
  where s.id = 'default';

  month_start := date_trunc('month', timezone('Asia/Kolkata', now())) at time zone 'Asia/Kolkata';

  select count(distinct o.id)::integer
  into orders_this_month
  from public.orders as o
  join public.order_items as oi on oi.order_id = o.id
  join public.products as p on p.id = oi.product_id
  where lower(coalesce(o.status, 'pending')) not in ('pending', 'cancelled', 'canceled')
    and coalesce(o.paid_at, o.created_at) >= month_start
    and public.is_custom_product_record(p.is_custom, p.category, p.categories);

  if slots_override is not null then
    remaining_slots := greatest(slots_override, 0);
  else
    remaining_slots := greatest(monthly_limit - coalesce(orders_this_month, 0), 0);
  end if;

  return jsonb_build_object(
    'custom_dispatch_working_days', dispatch_days,
    'custom_monthly_order_limit', monthly_limit,
    'custom_slots_override', slots_override,
    'custom_orders_this_month', coalesce(orders_this_month, 0),
    'remaining_slots', remaining_slots
  );
end;
$$;

revoke all on function public.get_custom_order_availability() from public;
grant execute on function public.get_custom_order_availability() to anon, authenticated, service_role;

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
    select oi.variant_id, sum(oi.quantity)::integer as quantity
    from public.order_items as oi
    left join public.products as p on p.id = oi.product_id
    where oi.order_id = target_order_id
      and oi.variant_id is not null
      and not public.is_custom_product_record(p.is_custom, p.category, p.categories)
    group by oi.variant_id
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
    select oi.variant_id, sum(oi.quantity)::integer as quantity
    from public.order_items as oi
    left join public.products as p on p.id = oi.product_id
    where oi.order_id = target_order_id
      and oi.variant_id is not null
      and not public.is_custom_product_record(p.is_custom, p.category, p.categories)
    group by oi.variant_id
  ) as item_totals
  where product_variants.id = item_totals.variant_id;

  update public.orders
  set inventory_deducted_at = null
  where id = target_order_id;
end;
$$;

revoke all on function public.deduct_order_stock(uuid) from public, anon;
grant execute on function public.deduct_order_stock(uuid) to authenticated, service_role;

revoke all on function public.restore_order_stock(uuid) from public, anon;
grant execute on function public.restore_order_stock(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
