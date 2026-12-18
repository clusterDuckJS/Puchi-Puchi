alter table public.products
  add column if not exists add_ons jsonb null;

update public.products
set add_ons = (
  select coalesce(
    jsonb_agg(item) filter (where item is not null),
    '[]'::jsonb
  )
  from (
    values
      (
        case
          when allow_name_plate = true then jsonb_build_object(
            'id', 'name_plate',
            'label', 'Add name plate',
            'price', 10000,
            'requires_text', true,
            'text_label', 'Name plate text',
            'text_placeholder', 'Name or short message'
          )
        end
      ),
      (
        case
          when allow_custom_name = true then jsonb_build_object(
            'id', 'custom_name',
            'label', 'Add name on base',
            'price', 0,
            'requires_text', true,
            'text_label', 'Name on base',
            'text_placeholder', 'Name or short message'
          )
        end
      ),
      (
        case
          when allow_product_box = true then jsonb_build_object(
            'id', 'product_box',
            'label', 'Add gift / product box',
            'price', 15000,
            'requires_text', false,
            'text_label', '',
            'text_placeholder', ''
          )
        end
      )
  ) as items(item)
)
where add_ons is null;

alter table public.custom_uploads
  add column if not exists selected_add_ons jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';
