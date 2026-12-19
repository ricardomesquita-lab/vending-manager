insert into public.product_categories (name) values ('Gomas')
on conflict (name) do nothing;
