alter table public.store_settings
  add column if not exists store_paused boolean not null default false,
  add column if not exists store_reopen_date text not null default 'soon';

alter table public.store_settings
  drop constraint if exists store_settings_reopen_date_length;

alter table public.store_settings
  add constraint store_settings_reopen_date_length check (
    char_length(store_reopen_date) <= 120
  );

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
    'remaining_slots', remaining_slots,
    'store_paused', is_store_paused,
    'store_reopen_date', reopen_date
  );
end;
$$;

revoke all on function public.get_custom_order_availability() from public;
grant execute on function public.get_custom_order_availability() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
