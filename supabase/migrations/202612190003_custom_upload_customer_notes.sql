alter table public.custom_uploads
  add column if not exists customer_notes text;

alter table public.custom_uploads
  drop constraint if exists custom_uploads_customer_notes_length;

alter table public.custom_uploads
  add constraint custom_uploads_customer_notes_length
  check (customer_notes is null or char_length(customer_notes) <= 500);

notify pgrst, 'reload schema';
