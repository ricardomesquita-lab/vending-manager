alter table public.products add column if not exists removed_at timestamptz;
alter table public.products add constraint removed_products_are_inactive check (removed_at is null or not active);

create or replace function public.set_product_removed(p_product_id uuid, p_remove boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_removed_at timestamptz;
begin
  if public.current_user_role() is distinct from 'administrator' then
    raise exception 'Apenas um administrador pode eliminar ou restaurar produtos.' using errcode = '42501';
  end if;

  select removed_at into v_removed_at from public.products where id = p_product_id for update;
  if not found then return 'missing'; end if;

  if not p_remove then
    update public.products set removed_at = null where id = p_product_id and removed_at is not null;
    return 'ok';
  end if;
  if v_removed_at is not null then return 'ok'; end if;

  if exists (select 1 from public.warehouse_stock where product_id = p_product_id and quantity > 0)
     or exists (select 1 from public.machine_stock where product_id = p_product_id and quantity > 0)
     or exists (select 1 from public.machine_slots where product_id = p_product_id and quantity > 0) then
    return 'stock';
  end if;

  if exists (select 1 from public.machine_slots where product_id = p_product_id and active) then
    return 'slot';
  end if;

  update public.products set removed_at = now(), active = false where id = p_product_id;
  return 'ok';
end;
$$;
revoke execute on function public.set_product_removed(uuid, boolean) from public;
