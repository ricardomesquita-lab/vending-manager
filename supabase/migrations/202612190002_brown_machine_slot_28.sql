insert into public.machine_slots (machine_id, selection_code)
select id, '28'
from public.machines
where code = 'M2'
on conflict (machine_id, selection_code) do nothing;
