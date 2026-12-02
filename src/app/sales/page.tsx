import { redirect } from "next/navigation";
import { PhaseTwoNav } from "@/components/phase-two-nav";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { machinePanelClasses, machinePanelHeadingClasses } from "@/features/machines/machine-panel-colors";
import { SalesForm } from "@/features/sales/sales-form";
import { VoidSaleControl } from "@/features/sales/void-sale-control";
import { createClient } from "@/lib/postgres/server";

export const dynamic = "force-dynamic";
const euro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const dateFormat = new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeZone: "Europe/Lisbon" });

export default async function SalesPage() {
  const store = await createClient();
  if (!store) redirect("/login");
  const { data: { user } } = await store.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: machines }, { data: machinePrices }, { data: machineSlots }, { data: productsData }, { data: warehouse }, { data: sales, error }] = await Promise.all([
    store.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    store.from("machines").select("id,name,code").eq("status", "active").order("name"),
    store.from("machine_product_prices").select("machine_id,product_id,sale_price_gross"),
    store.from("machine_slots").select("id,machine_id,selection_code,product_id,quantity,capacity,active,products(id,name,image_url,sale_price_gross,active)").eq("active", true).order("selection_code"),
    store.from("products").select("id,name,image_url,sale_price_gross,active").eq("active", true).order("name"),
    store.from("warehouse_stock").select("product_id,quantity"),
    store.from("sales").select("id,machine_id,sale_date,status,total_inc_vat,total_ex_vat,total_cost_ex_vat,gross_margin,created_at,created_by,void_reason,machines(name,code),sale_lines(product_id,machine_slot_id,quantity,line_total_inc_vat,products(name,image_url),machine_slots(selection_code))").order("created_at", { ascending: false }).limit(50),
  ]);

  const overrides = new Map((machinePrices ?? []).map((row) => [`${row.machine_id}:${row.product_id}`, Number(row.sale_price_gross)]));
  const warehouseByProduct = new Map((warehouse ?? []).map((row) => [row.product_id, row.quantity]));
  const salesProducts = (productsData ?? []).map((product) => ({ ...product, warehouse_quantity: warehouseByProduct.get(product.id) ?? 0 }));
  const isAdmin = profile?.role === "administrator";
  const slotOptions = (machineSlots ?? []).map((slot) => {
    const product = slot.products?.[0] ?? null;
    return { ...slot, product, price: product && slot.product_id ? overrides.get(`${slot.machine_id}:${slot.product_id}`) ?? null : null };
  });

  return <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
    <header className="mb-6"><p className="text-sm font-semibold tracking-wide text-[var(--brand)]">VENDING MANAGER</p><h1 className="mt-1 text-2xl font-semibold">Vendas</h1></header>
    <PhaseTwoNav />
    <section className="mt-7"><div className="mb-3"><h2 className="text-lg font-semibold">Registar venda</h2><p className="mt-1 text-sm text-[var(--muted)]">Ao registar uma venda, a mesma quantidade é reposta automaticamente a partir do armazém.</p></div><SalesForm machines={machines ?? []} slots={slotOptions} products={salesProducts} isAdmin={isAdmin} /></section>
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Histórico operacional</h2>
      {error ? <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar as vendas. Confirme se as migrations foram aplicadas.</p> : sales?.length ? <div className="space-y-3">{sales.map((sale) => {
        const code = sale.machines?.[0]?.code;
        const dark = code === "M3";
        return <article key={sale.id} className={`rounded-2xl border p-5 ${machinePanelClasses(code)} ${dark ? "text-white" : ""} ${sale.status === "voided" ? "opacity-70" : ""}`}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className={`font-semibold ${machinePanelHeadingClasses(code)}`}>{sale.machines?.[0]?.name ?? "Máquina"} · {dateFormat.format(new Date(`${sale.sale_date}T12:00:00Z`))}</h3><p className={`mt-1 text-xs ${dark ? "text-neutral-300" : "text-[var(--muted)]"}`}>{new Date(sale.created_at).toLocaleTimeString("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" })} · Utilizador {sale.created_by.slice(0, 8)}</p></div><div className="text-right"><span className={`rounded-full px-2.5 py-1 text-xs ${sale.status === "confirmed" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{sale.status === "confirmed" ? "Confirmada" : "Anulada"}</span><p className="mt-2 text-lg font-semibold">{euro.format(sale.total_inc_vat)}</p></div></div>
          <ul className="mt-4 flex flex-wrap gap-2">{sale.sale_lines.map((line: { product_id: string; quantity: number; products: { name: string; image_url: string | null }[]; machine_slots: { selection_code: string }[] }) => { const product = line.products?.[0]; return <li key={line.product_id} className="flex items-center gap-2 rounded-full bg-slate-100 py-1 pl-1 pr-3 text-sm text-slate-800"><ProductThumbnail imageUrl={product?.image_url} name={product?.name ?? "Produto"} size="xs" />{product?.name ?? "Produto"} · {line.quantity} un.{line.machine_slots?.[0]?.selection_code ? ` · Posição ${line.machine_slots[0].selection_code}` : ""}</li>; })}</ul>
          <div className={`mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs ${dark ? "text-neutral-300" : "text-[var(--muted)]"}`}><span>Sem IVA: {euro.format(sale.total_ex_vat)}</span><span>Custo: {euro.format(sale.total_cost_ex_vat)}</span><span>Margem bruta: {euro.format(sale.gross_margin)}</span></div>
          {sale.void_reason && <p className="mt-3 text-sm text-red-700">Justificação: {sale.void_reason}</p>}
          {isAdmin && sale.status === "confirmed" && <VoidSaleControl saleId={sale.id} />}
        </article>;
      })}</div> : <p className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-8 text-center text-sm text-[var(--muted)]">Ainda não há vendas registadas.</p>}
    </section>
  </main>;
}
