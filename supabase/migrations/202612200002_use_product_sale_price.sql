create or replace function public.register_sale(
  p_machine_id uuid,
  p_sale_date date,
  p_lines jsonb,
  p_request_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale_id uuid;
  v_existing_fingerprint text;
  v_fingerprint text;
  v_machine_status public.machine_status;
  v_line record;
  v_product_name text;
  v_unit_price_gross numeric(12,2);
  v_vat_rate numeric(5,2);
  v_unit_cost numeric(12,4);
  v_available integer;
  v_line_gross numeric(14,2);
  v_line_ex numeric(14,2);
  v_line_vat numeric(14,2);
  v_line_cost numeric(14,4);
  v_total_ex numeric(14,2) := 0;
  v_total_vat numeric(14,2) := 0;
  v_total_gross numeric(14,2) := 0;
  v_total_cost numeric(14,4) := 0;
  v_count integer;
  v_distinct_count integer;
begin
  if auth.uid() is null or public.current_user_role() is null or public.current_user_role() not in ('administrator', 'operator') then
    raise exception 'É necessário iniciar sessão para registar vendas.' using errcode = '42501';
  end if;
  if p_request_key is null or p_sale_date is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'A venda precisa de máquina, data e pelo menos um produto.' using errcode = '22023';
  end if;
  select count(*), count(distinct x.product_id)
    into v_count, v_distinct_count
    from jsonb_to_recordset(p_lines) as x(product_id uuid, quantity integer);
  if v_count = 0 or v_count <> v_distinct_count then
    raise exception 'A lista de produtos está vazia ou contém produtos repetidos.' using errcode = '22023';
  end if;
  v_fingerprint := p_machine_id::text || '|' || p_sale_date::text || '|' || p_lines::text;

  select status into v_machine_status from public.machines where id = p_machine_id for update;
  if not found or v_machine_status <> 'active' then
    raise exception 'Máquina inexistente ou inativa.' using errcode = '22023';
  end if;
  if exists (select 1 from public.cash_closures where machine_id = p_machine_id and cash_date = p_sale_date) then
    raise exception 'O caixa desse dia já foi fechado.' using errcode = '55000';
  end if;

  insert into public.sales (request_key, request_fingerprint, machine_id, sale_date, created_by)
  values (p_request_key, v_fingerprint, p_machine_id, p_sale_date, auth.uid())
  on conflict (request_key) do nothing
  returning id into v_sale_id;
  if v_sale_id is null then
    select id, request_fingerprint into v_sale_id, v_existing_fingerprint from public.sales where request_key = p_request_key;
    if v_existing_fingerprint <> v_fingerprint then
      raise exception 'A chave da operação já foi usada com dados diferentes.' using errcode = '23505';
    end if;
    return v_sale_id;
  end if;

  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(product_id uuid, quantity integer)
    order by x.product_id
  loop
    if v_line.quantity is null or v_line.quantity <= 0 then
      raise exception 'As quantidades vendidas devem ser superiores a zero.' using errcode = '22023';
    end if;
    select name, sale_price_gross, vat_rate, average_cost_ex_vat
      into v_product_name, v_unit_price_gross, v_vat_rate, v_unit_cost
      from public.products where id = v_line.product_id and active for update;
    if not found then
      raise exception 'Produto inexistente ou inativo: %', v_line.product_id using errcode = '22023';
    end if;
    -- New sales use the product price for every machine. Existing sale lines retain their prices.
    select quantity into v_available from public.machine_stock
      where machine_id = p_machine_id and product_id = v_line.product_id for update;
    if not found or v_available < v_line.quantity then
      raise exception 'Stock insuficiente na máquina para %.', v_product_name using errcode = '23514';
    end if;

    v_line_gross := round(v_line.quantity * v_unit_price_gross, 2);
    v_line_ex := round(v_line_gross / (1 + v_vat_rate / 100), 2);
    v_line_vat := v_line_gross - v_line_ex;
    v_line_cost := round(v_line.quantity * v_unit_cost, 4);
    insert into public.sale_lines (
      sale_id, product_id, quantity, unit_price_gross, vat_rate,
      line_total_ex_vat, line_vat, line_total_inc_vat,
      unit_cost_ex_vat, line_cost_ex_vat, line_margin
    ) values (
      v_sale_id, v_line.product_id, v_line.quantity, v_unit_price_gross, v_vat_rate,
      v_line_ex, v_line_vat, v_line_gross, v_unit_cost, v_line_cost, v_line_ex - v_line_cost
    );
    update public.machine_stock set quantity = quantity - v_line.quantity, updated_at = now()
    where machine_id = p_machine_id and product_id = v_line.product_id;
    insert into public.stock_movements (
      movement_type, location, machine_id, product_id, quantity_delta,
      unit_cost_ex_vat, reference_id, created_by
    ) values (
      'sale_out', 'machine', p_machine_id, v_line.product_id, -v_line.quantity,
      v_unit_cost, v_sale_id, auth.uid()
    );
    v_total_ex := v_total_ex + v_line_ex;
    v_total_vat := v_total_vat + v_line_vat;
    v_total_gross := v_total_gross + v_line_gross;
    v_total_cost := v_total_cost + v_line_cost;
  end loop;

  update public.sales set
    total_ex_vat = v_total_ex,
    total_vat = v_total_vat,
    total_inc_vat = v_total_gross,
    total_cost_ex_vat = v_total_cost,
    gross_margin = v_total_ex - v_total_cost
  where id = v_sale_id;
  return v_sale_id;
end;
$$;
