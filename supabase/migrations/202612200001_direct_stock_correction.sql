create function public.correct_direct_stock(
  p_product_id uuid,
  p_slot_id uuid,
  p_expected integer,
  p_quantity integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slot public.machine_slots%rowtype;
  v_count_id uuid;
  v_balance integer;
  v_slot_sum bigint;
  v_total bigint;
  v_scope public.inventory_scope;
  v_reason text;
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'administrator' then
    raise exception 'Só um administrador pode corrigir o stock.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 0 or p_expected is null or p_expected < 0 then
    raise exception 'Quantidade inválida.' using errcode = '22023';
  end if;
  perform 1 from public.products
  where id = p_product_id and removed_at is null for key share;
  if not found then
    raise exception 'Produto indisponível.' using errcode = '22023';
  end if;

  if p_slot_id is null then
    v_scope := 'warehouse';
    v_reason := 'Correção direta na ficha de produto';
    insert into public.warehouse_stock (product_id, quantity)
    values (p_product_id, 0) on conflict do nothing;
    select quantity into v_balance from public.warehouse_stock
    where product_id = p_product_id for update;
    if v_balance <> p_expected then
      raise exception 'O saldo mudou desde que a ficha foi aberta.' using errcode = '40001';
    end if;
    v_total := p_quantity;
  else
    v_scope := 'machine';
    -- Use the same slot-then-aggregate lock order as replenishments and slot sales.
    select s.* into v_slot from public.machine_slots s
    join public.machines m on m.id = s.machine_id
    where s.id = p_slot_id and s.active and s.product_id = p_product_id and m.status = 'active'
    for update of s;
    if not found or v_slot.quantity <> p_expected then
      raise exception 'A posição ou a quantidade mudou.' using errcode = '40001';
    end if;
    if p_quantity > v_slot.capacity then
      raise exception 'A quantidade ultrapassa a capacidade da posição.' using errcode = '23514';
    end if;
    v_reason := 'Correção direta de stock · posição ' || v_slot.selection_code;
    insert into public.machine_stock (machine_id, product_id, quantity)
    values (v_slot.machine_id, p_product_id, 0) on conflict do nothing;
    select quantity into v_balance from public.machine_stock
    where machine_id = v_slot.machine_id and product_id = p_product_id for update;
    select coalesce(sum(quantity), 0) into v_slot_sum from public.machine_slots
    where active and machine_id = v_slot.machine_id and product_id = p_product_id;
    if v_balance <> v_slot_sum then
      -- Do not silently redistribute a pre-existing, unallocated machine balance.
      raise exception 'O total da máquina não coincide com o das posições.' using errcode = 'P0002';
    end if;
    v_total := v_balance::bigint - v_slot.quantity + p_quantity;
  end if;

  if p_quantity = p_expected then
    return null;
  end if;
  if v_total > 2147483647 then
    raise exception 'Quantidade inválida.' using errcode = '22023';
  end if;

  -- Reuse the stock ledger and confirmed inventory history, without a sale or transfer.
  v_count_id := public.record_inventory_count(
    v_scope, v_slot.machine_id, v_reason,
    jsonb_build_array(jsonb_build_object('product_id', p_product_id, 'quantity_counted', v_total))
  );
  perform public.approve_inventory_count(v_count_id);
  if p_slot_id is not null then
    update public.machine_slots set quantity = p_quantity, updated_at = now() where id = p_slot_id;
  end if;
  return v_count_id;
end;
$$;

revoke all on function public.correct_direct_stock(uuid, uuid, integer, integer) from public;
grant execute on function public.correct_direct_stock(uuid, uuid, integer, integer) to authenticated;
