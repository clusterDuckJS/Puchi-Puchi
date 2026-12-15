-- Support manual WhatsApp / Instagram orders in Admin Dashboard
alter table public.orders
  alter column user_id drop not null;

alter table public.orders
  add column if not exists order_source text not null default 'website',
  add column if not exists social_handle text null,
  add column if not exists order_notes text null;

alter table public.orders
  drop constraint if exists orders_order_source_check,
  drop constraint if exists orders_social_handle_length,
  drop constraint if exists orders_order_notes_length;

alter table public.orders
  add constraint orders_order_source_check
    check (order_source in ('website', 'whatsapp', 'instagram', 'other')),
  add constraint orders_social_handle_length
    check (social_handle is null or char_length(social_handle) <= 100),
  add constraint orders_order_notes_length
    check (order_notes is null or char_length(order_notes) <= 1000);

create or replace function public.assign_order_number(target_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_order_number integer;
begin
  if auth.role() <> 'service_role' and not public.is_admin() then
    raise exception 'Forbidden';
  end if;

  update public.orders
  set order_number = coalesce(order_number, nextval('public.order_number_seq')::integer)
  where id = target_order_id
  returning order_number into assigned_order_number;

  return assigned_order_number;
end;
$$;

revoke all on function public.assign_order_number(uuid) from public, anon;
grant execute on function public.assign_order_number(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
