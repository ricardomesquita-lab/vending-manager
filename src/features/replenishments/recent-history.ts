/** A read-only view of the existing movements, aggregated before the display limit. */
export type RecentMachineHistoryEntry = {
  id: string;
  kind: "sale" | "voided" | "replenishment";
  created_at: string;
  sale_date: string | null;
  notes: string;
  machine_name: string;
  machine_code: string;
  full_name: string | null;
  lines: { quantity: number; product_name: string; image_url: string | null; selection_code: string | null }[];
};

export const recentMachineHistorySql = `
with sale_groups as (
  select s.machine_id, s.sale_date, s.created_by, s.status,
         l.product_id, l.machine_slot_id,
         -- Do not combine voids or old lines without a known position.
         case when s.status <> 'confirmed' or l.machine_slot_id is null then s.id end as separate_sale_id,
         sum(l.quantity)::integer as quantity, max(s.created_at) as created_at
  from public.sale_auto_replenishments a
  join public.sales s on s.id = a.sale_id
  join public.sale_lines l on l.sale_id = s.id
  group by s.machine_id, s.sale_date, s.created_by, s.status,
           l.product_id, l.machine_slot_id, separate_sale_id
), history as (
  select concat_ws(':', 'sale', g.machine_id, g.sale_date, g.created_by, g.status,
                   g.product_id, g.machine_slot_id, g.separate_sale_id) as id,
         case when g.status = 'voided' then 'voided' else 'sale' end as kind,
         g.created_at, g.sale_date, 'Reposição automática após venda'::text as notes,
         m.name as machine_name, m.code as machine_code, p.full_name,
         json_build_array(json_build_object(
           'quantity', g.quantity, 'product_name', pr.name, 'image_url', pr.image_url,
           'selection_code', sl.selection_code)) as lines
  from sale_groups g
  join public.machines m on m.id = g.machine_id
  join public.products pr on pr.id = g.product_id
  left join public.profiles p on p.id = g.created_by
  left join public.machine_slots sl on sl.id = g.machine_slot_id

  union all

  select r.id::text, 'replenishment', r.created_at, null::date, r.notes,
         m.name, m.code, p.full_name,
         (select coalesce(json_agg(json_build_object(
           'quantity', l.quantity, 'product_name', pr.name, 'image_url', pr.image_url,
           'selection_code', sl.selection_code) order by sl.selection_code, l.id), '[]'::json)
          from public.replenishment_lines l
          join public.products pr on pr.id = l.product_id
          left join public.machine_slots sl on sl.id = l.machine_slot_id
          where l.replenishment_id = r.id) as lines
  from public.replenishments r
  join public.machines m on m.id = r.machine_id
  left join public.profiles p on p.id = r.created_by
  where not exists (select 1 from public.sale_auto_replenishments a where a.replenishment_id = r.id)
)
select row_to_json(entry) as record
from (select * from history order by created_at desc, id limit 50) entry
`;
