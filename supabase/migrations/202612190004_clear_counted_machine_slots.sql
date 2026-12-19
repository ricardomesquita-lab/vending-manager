create function public.clear_counted_machine_slots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A total of zero determines each position unambiguously, even when
  -- the same product is assigned to several positions.
  update public.machine_slots as slot
  set quantity = 0, updated_at = now()
  from public.inventory_count_lines as line
  where line.inventory_count_id = new.id
    and line.quantity_counted = 0
    and slot.machine_id = new.machine_id
    and slot.product_id = line.product_id
    and slot.active
    and slot.quantity <> 0;
  return new;
end;
$$;

revoke all on function public.clear_counted_machine_slots() from public;

create trigger clear_counted_machine_slots
  after update of status on public.inventory_counts
  for each row
  when (old.status = 'pending_approval' and new.status = 'confirmed' and new.scope = 'machine')
  execute function public.clear_counted_machine_slots();
