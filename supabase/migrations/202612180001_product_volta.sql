alter table public.products
  add column if not exists has_volta boolean not null default false;
