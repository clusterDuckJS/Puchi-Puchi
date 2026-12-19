-- Security hardening: prevent authenticated shoppers from tampering with
-- server-managed order columns on INSERT or UPDATE of pending orders.
create or replace function public.protect_pending_order_fields()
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
    new.order_number := null;
    new.paid_at := null;
    new.dispatched_at := null;
    new.inventory_deducted_at := null;
    new.tracking_id := null;
    new.tracking_notes := null;
    new.tracking_carrier := null;
    new.cashfree_order_id := null;
    new.cashfree_payment_id := null;
    new.cashfree_payment_status := null;
    new.checkout_started_at := null;
    new.order_source := 'website';
    new.social_handle := null;
    new.order_notes := null;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id
      or new.order_number is distinct from old.order_number
      or new.paid_at is distinct from old.paid_at
      or new.dispatched_at is distinct from old.dispatched_at
      or new.inventory_deducted_at is distinct from old.inventory_deducted_at
      or new.tracking_id is distinct from old.tracking_id
      or new.tracking_notes is distinct from old.tracking_notes
      or new.tracking_carrier is distinct from old.tracking_carrier
      or new.cashfree_order_id is distinct from old.cashfree_order_id
      or new.cashfree_payment_id is distinct from old.cashfree_payment_id
      or new.cashfree_payment_status is distinct from old.cashfree_payment_status
      or new.checkout_started_at is distinct from old.checkout_started_at
      or new.order_source is distinct from old.order_source
      or new.social_handle is distinct from old.social_handle
      or new.order_notes is distinct from old.order_notes
      or new.shipping_method is distinct from old.shipping_method
      or new.shipping_amount is distinct from old.shipping_amount
      or new.has_insurance is distinct from old.has_insurance
      or new.insurance_amount is distinct from old.insurance_amount
      or new.crafting_speed is distinct from old.crafting_speed
      or new.crafting_speed_fee is distinct from old.crafting_speed_fee
      or new.selected_address_id is distinct from old.selected_address_id
      or new.delivery_address is distinct from old.delivery_address
      or new.customer_name is distinct from old.customer_name
      or new.customer_email is distinct from old.customer_email
      or new.customer_phone is distinct from old.customer_phone
    then
      raise exception 'Protected order fields can only be modified by the server or administrators.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_pending_order_fields_before_write on public.orders;
create trigger protect_pending_order_fields_before_write
before insert or update on public.orders
for each row
execute function public.protect_pending_order_fields();

-- Pin search_path on custom product helper.
alter function public.is_custom_product_record(boolean, text, text[]) set search_path = public;

-- Count total custom figurine units (not distinct orders) toward monthly slot capacity.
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
  is_store_paused boolean := false;
  reopen_date text := 'soon';
  month_start timestamptz;
  orders_this_month integer := 0;
  remaining_slots integer := 20;
begin
  select
    coalesce(s.custom_dispatch_working_days, 5),
    coalesce(s.custom_monthly_order_limit, 20),
    s.custom_slots_override,
    coalesce(s.store_paused, false),
    coalesce(nullif(btrim(s.store_reopen_date), ''), 'soon')
  into
    dispatch_days,
    monthly_limit,
    slots_override,
    is_store_paused,
    reopen_date
  from public.store_settings as s
  where s.id = 'default';

  month_start := date_trunc('month', timezone('Asia/Kolkata', now())) at time zone 'Asia/Kolkata';

  select coalesce(sum(greatest(coalesce(oi.quantity, 1), 1)), 0)::integer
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
    'remaining_slots', remaining_slots,
    'store_paused', is_store_paused,
    'store_reopen_date', reopen_date
  );
end;
$$;

revoke all on function public.get_custom_order_availability() from public;
grant execute on function public.get_custom_order_availability() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
