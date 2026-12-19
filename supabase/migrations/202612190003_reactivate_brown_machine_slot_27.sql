-- Position 27 was retired by 202611040010; it belongs on the second shelf.
insert into public.machine_slots as slot (machine_id, selection_code, active)
select id, '27', true
from public.machines
where code = 'M2'
on conflict (machine_id, selection_code) do update
set active = excluded.active, updated_at = now()
where not slot.active;
