/** A read-only view of the existing movements, aggregated before the display limit. */
export type RecentMachineHistoryEntry = {
  id: string;
  kind: "sale" | "voided" | "replenishment";
  created_at: string;
  sale_date: string | null;
  undo_sale_id: string | null;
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
         sum(l.quantity)::integer as quantity, max(s.created_at) as created_at,
         max(s.void_reason) as void_reason,
         bool_or(a.sale_id is not null) as includes_auto,
         bool_and(a.sale_id is not null) as all_auto,
         (array_agg(s.id order by s.created_at desc, s.id desc) filter (
           where s.status = 'confirmed' and l.quantity = 1 and l.machine_slot_id is not null
             and not exists (select 1 from public.sale_lines other where other.sale_id = s.id and other.id <> l.id)
         ))[1] as undo_sale_id
  from public.sales s
  join public.sale_lines l on l.sale_id = s.id
  left join public.sale_auto_replenishments a on a.sale_id = s.id
  where l.machine_slot_id is not null or a.sale_id is not null
  group by s.machine_id, s.sale_date, s.created_by, s.status,
           l.product_id, l.machine_slot_id, separate_sale_id
), history as (
  select concat_ws(':', 'sale', g.machine_id, g.sale_date, g.created_by, g.status,
                   g.product_id, g.machine_slot_id, g.separate_sale_id) as id,
         case when g.status = 'voided' then 'voided' else 'sale' end as kind,
         g.created_at, g.sale_date, g.undo_sale_id,
         case when g.status = 'voided' then coalesce(g.void_reason, 'Venda anulada')
              when g.all_auto then 'Reposição automática após venda (registo anterior)'
              when g.includes_auto then 'Inclui vendas anteriores com reposição automática'
              else 'Venda sem reposição automática' end as notes,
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

  select r.id::text, 'replenishment', r.created_at, null::date, null::uuid, r.notes,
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

/** Reverse exactly one original click. The existing void function locks the sale and
 * restores machine stock for new sales, or warehouse stock for historical automatic
 * replenishments, atomically; it rejects a second reversal. */
export const voidRecentMachineClickSql = `
select public.void_sale(s.id, 'Clique por engano') as result
from public.sales s
where s.id = $1::uuid and s.status = 'confirmed'
  and exists (
    select 1 from public.sale_lines l where l.sale_id = s.id
    group by l.sale_id
    having count(*) = 1 and sum(l.quantity) = 1 and count(l.machine_slot_id) = 1
  )
`;
