import { redirect } from "next/navigation";
import { PhaseTwoNav } from "@/components/phase-two-nav";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { InventorySection } from "@/features/inventory/inventory-section";
import { machinePanelClasses, machinePanelHeadingClasses } from "@/features/machines/machine-panel-colors";
import { createClient } from "@/lib/postgres/server";

export const dynamic = "force-dynamic";

const euro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });

export default async function StockPage() {
  const store = await createClient();
  if (!store) redirect("/login");
  const { data: { user } } = await store.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: warehouseRows, error: warehouseError }, { data: machineRows, error: machineError }, { data: movements, error: movementsError }, { data: products }, { data: machines }, { data: counts, error: countsError }] = await Promise.all([
    store.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    store.from("warehouse_stock").select("product_id,quantity,products(name,image_url,warehouse_minimum,average_cost_ex_vat,removed_at)").order("product_id"),
    store.from("machine_stock").select("machine_id,product_id,quantity,machines(name,code),products(name,image_url,average_cost_ex_vat,removed_at)").order("machine_id"),
    store.from("stock_movements").select("id,movement_type,location,quantity_delta,created_at,created_by,reason,products(name,image_url),machines(name)").order("created_at", { ascending: false }).limit(50),
    store.from("products").select("id,name,image_url").eq("active", true).order("name"),
    store.from("machines").select("id,name,code").eq("status", "active").order("name"),
    store.from("inventory_counts").select("id,scope,status,machine_id,justification,created_at,machines(name,code),profiles(full_name),inventory_count_lines(product_id,quantity_before,quantity_counted,quantity_difference,products(name,image_url))").order("created_at", { ascending: false }).limit(30),
  ]);
  // Hide old empty stock rows, but never hide a positive physical quantity.
  const warehouse = (warehouseRows ?? []).filter(row => row.quantity > 0 || !row.products?.[0]?.removed_at);
  const machineStock = (machineRows ?? []).filter(row => row.quantity > 0 || !row.products?.[0]?.removed_at);
  const error = warehouseError || machineError || movementsError;
  const warehouseValue = (warehouse ?? []).reduce((sum, row) => sum + row.quantity * Number(row.products?.[0]?.average_cost_ex_vat ?? 0), 0);
  const machineValue = (machineStock ?? []).reduce((sum, row) => sum + row.quantity * Number(row.products?.[0]?.average_cost_ex_vat ?? 0), 0);

  return <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
    <header className="mb-6"><h1 className="mt-1 text-2xl font-semibold">Stocks</h1></header>
    <PhaseTwoNav />
    {error ? <p className="mt-7 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar o stock. Confirme se as migrations foram aplicadas.</p> : <>
      <div className="mt-7 grid gap-3 sm:grid-cols-2"><article className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-sm text-[var(--muted)]">Valor de custo no armazém</p><p className="mt-2 text-2xl font-semibold">{euro.format(warehouseValue)}</p></article><article className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-sm text-[var(--muted)]">Valor de custo nas máquinas</p><p className="mt-2 text-2xl font-semibold">{euro.format(machineValue)}</p></article></div>
      <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Armazém</h2>{warehouse?.length ? <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-white"><table className="w-full min-w-[540px] text-left text-sm"><thead className="border-b border-[var(--line)] bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Produto</th><th className="px-4 py-3">Quantidade</th><th className="px-4 py-3">Mínimo</th><th className="px-4 py-3 text-right">Valor a custo</th></tr></thead><tbody>{warehouse.map((row) => { const product = row.products?.[0]; const low = row.quantity <= Number(product?.warehouse_minimum ?? 0); return <tr key={row.product_id} className="border-b last:border-0"><td className="px-4 py-3"><span className="flex items-center gap-3"><ProductThumbnail imageUrl={product?.image_url} name={product?.name ?? "Produto"} size="sm" /><span className="font-medium">{product?.name ?? "Produto removido"}</span></span></td><td className={`px-4 py-3 ${low ? "font-semibold text-amber-700" : ""}`}>{row.quantity}{low ? " · Baixo" : ""}</td><td className="px-4 py-3">{product?.warehouse_minimum ?? 0}</td><td className="px-4 py-3 text-right">{euro.format(row.quantity * Number(product?.average_cost_ex_vat ?? 0))}</td></tr>; })}</tbody></table></div> : <p className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-8 text-center text-sm text-[var(--muted)]">O armazém ainda não tem movimentos de stock.</p>}</section>
      <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Máquinas</h2>{machineStock?.length ? <div className="grid gap-3 sm:grid-cols-2">{machineStock.map((row) => { const product = row.products?.[0]; const code = row.machines?.[0]?.code; const dark = code === "M3"; return <article key={`${row.machine_id}-${row.product_id}`} className={`rounded-2xl border p-4 ${machinePanelClasses(code)} ${dark ? "text-white" : ""}`}><div className="flex items-center justify-between gap-3"><h3 className={`font-semibold ${machinePanelHeadingClasses(code)}`}>{row.machines?.[0]?.name ?? "Máquina"}</h3><span className={`text-sm ${dark ? "text-neutral-100" : "text-slate-600"}`}>{row.quantity} un.</span></div><p className={`mt-1 flex items-center gap-2 text-sm ${dark ? "text-neutral-300" : "text-[var(--muted)]"}`}><ProductThumbnail imageUrl={product?.image_url} name={product?.name ?? "Produto"} size="xs" />{product?.name ?? "Produto"}</p></article>; })}</div> : <p className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-8 text-center text-sm text-[var(--muted)]">As máquinas ainda não têm stock.</p>}</section>
      <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Movimentos recentes</h2>{movements?.length ? <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-white"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-[var(--line)] bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Data</th><th className="px-4 py-3">Movimento</th><th className="px-4 py-3">Produto</th><th className="px-4 py-3">Local</th><th className="px-4 py-3">Quantidade</th><th className="px-4 py-3">Utilizador</th></tr></thead><tbody>{movements.map((movement) => { const product = movement.products?.[0]; return <tr key={movement.id} className="border-b last:border-0"><td className="px-4 py-3">{new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" }).format(new Date(movement.created_at))}</td><td className="px-4 py-3">{movement.movement_type === "purchase_in" ? "Compra" : movement.movement_type === "replenishment_out" ? "Reposição · saída" : movement.movement_type === "replenishment_in" ? "Reposição · entrada" : movement.movement_type === "sale_out" ? "Venda" : movement.movement_type === "sale_reversal_in" ? "Anulação de venda" : "Correção de inventário"}</td><td className="px-4 py-3"><span className="flex items-center gap-2"><ProductThumbnail imageUrl={product?.image_url} name={product?.name ?? "Produto"} size="xs" />{product?.name ?? "Produto"}</span></td><td className="px-4 py-3">{movement.location === "warehouse" ? "Armazém" : movement.machines?.[0]?.name ?? "Máquina"}</td><td className={`px-4 py-3 font-medium ${movement.quantity_delta < 0 ? "text-amber-700" : "text-emerald-700"}`}>{movement.quantity_delta > 0 ? "+" : ""}{movement.quantity_delta}</td><td className="px-4 py-3 font-mono text-xs">{movement.created_by.slice(0, 8)}</td></tr>; })}</tbody></table></div> : <p className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-8 text-center text-sm text-[var(--muted)]">Ainda não há movimentos registados.</p>}</section>
      <InventorySection products={products ?? []} machines={machines ?? []} counts={counts ?? []} isAdmin={profile?.role === "administrator"} error={Boolean(countsError)} />
    </>}
  </main>;
}
