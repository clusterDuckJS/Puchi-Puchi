-- Add missing foreign-key and common lookup indexes to eliminate repeated
-- sequential scans across core storefront, cart, and admin tables.

create index if not exists order_items_order_id_idx
  on public.order_items (order_id);

create index if not exists order_items_variant_id_idx
  on public.order_items (variant_id);

create index if not exists order_items_product_id_idx
  on public.order_items (product_id);

create index if not exists orders_user_id_status_created_at_idx
  on public.orders (user_id, status, created_at desc);

create index if not exists orders_status_created_at_idx
  on public.orders (status, created_at desc);

create index if not exists product_variants_product_id_idx
  on public.product_variants (product_id);

create index if not exists custom_uploads_order_item_id_idx
  on public.custom_uploads (order_item_id);

create index if not exists user_addresses_user_id_created_at_idx
  on public.user_addresses (user_id, is_default desc, created_at desc);

create index if not exists reviews_approved_date_idx
  on public.reviews (review_date desc, created_at desc)
  where is_approved = true;

analyze public.order_items, public.orders, public.product_variants, public.custom_uploads, public.user_addresses, public.reviews;
