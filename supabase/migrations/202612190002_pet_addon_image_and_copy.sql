update public.products
set add_ons = (
  select coalesce(
    jsonb_agg(
      case
        when item->>'id' = 'add_your_pet_figurine' then
          item || jsonb_build_object(
            'label', 'Add a Mini Pet Figurine (5 cm)',
            'description', 'A custom 5 cm mini figurine of your pet crafted alongside your main figure.',
            'requires_image', true,
            'image_label', 'Upload your pet''s photo',
            'image_placeholder', 'Clear photo of your pet (PNG, JPG, WEBP, or HEIC up to 15MB)'
          )
        else item
      end
      order by ord
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(coalesce(public.products.add_ons, '[]'::jsonb)) with ordinality as t(item, ord)
)
where slug = 'personalized-funko-pop-single'
  and exists (
    select 1
    from jsonb_array_elements(coalesce(public.products.add_ons, '[]'::jsonb)) as elem
    where elem->>'id' = 'add_your_pet_figurine'
  );

notify pgrst, 'reload schema';
