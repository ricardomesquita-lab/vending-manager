import { redirect } from "next/navigation";
import { PhaseTwoNav } from "@/components/phase-two-nav";
import { ProductForm } from "@/features/products/product-form";
import { ProductRemovalControl } from "@/features/products/product-removal-control";
import { ProductEditDialog } from "@/features/products/product-edit-dialog";
import { ProductCatalogueSearch } from "@/features/products/product-catalogue-search";
import { MachinePriceForm } from "@/features/products/machine-price-form";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { purchaseCost, purchaseCostWithVolta, VOLTA_DEPOSIT } from "@/features/products/volta.mjs";
import type { StockPosition } from "@/features/inventory/direct-stock-editor";
import { createClient } from "@/lib/postgres/server";

export const dynamic = "force-dynamic";
const euro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });

export default async function ProductsPage() {
  const store = await createClient();
  if (!store) redirect("/login");
  const { data: { user } } = await store.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: categories }, { data: suppliers }, { data: machines }, { data: machinePrices }, { data: priceHistory }, { data: products, error }, { data: warehouse, error: warehouseError }, { data: positions, error: positionsError }] = await Promise.all([
    store.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    store.from("product_categories").select("id,name").eq("active", true).order("name"),
    store.from("suppliers").select("id,name").eq("active", true).order("name"),
    store.from("machines").select("id,name").eq("status", "active").order("name"),
    store.from("machine_product_prices").select("id,sale_price_gross,machines(name),products(name,image_url)").isNull("products.removed_at").order("created_at", { ascending: false }),
    store.from("product_price_history").select("id,sale_price_gross,changed_at,machines(name),products(name,image_url)").order("changed_at", { ascending: false }).limit(50),
    store.from("products").select("id,name,image_url,category_id,description,preferred_supplier_id,vat_rate,sale_price_gross,average_cost_ex_vat,has_volta,warehouse_minimum,active,removed_at,product_categories(name)").order("name"),
    store.from("warehouse_stock").select("product_id,quantity"),
    store.from("machine_slots").select("id,machine_id,product_id,quantity,capacity,selection_code").eq("active", true).order("selection_code"),
  ]);
  const warehouseByProduct = new Map<string, number>((warehouse ?? []).map(row => [row.product_id, row.quantity]));
  const positionsByProduct = new Map<string, StockPosition[]>();
  const machineNames = new Map<string, string>((machines ?? []).map(row => [row.id, row.name]));
  for (const position of positions ?? []) {
    const machineName = machineNames.get(position.machine_id);
    if (!machineName || !position.product_id) continue;
    const items = positionsByProduct.get(position.product_id) ?? [];
    items.push({ id: position.id, machineName, selectionCode: position.selection_code, quantity: position.quantity, capacity: position.capacity });
    positionsByProduct.set(position.product_id, items);
  }
  const isAdmin = profile?.role === "administrator";
  const catalogue = (products ?? []).filter(product => !product.removed_at);
  const removed = (products ?? []).filter(product => product.removed_at);
  const activeProducts = catalogue.filter((product) => product.active).map(({ id, name, image_url }) => ({ id, name, image_url }));

  return <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
    <header className="mb-6"><h1 className="mt-1 text-2xl font-semibold">Produtos</h1></header>
    <PhaseTwoNav />
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Catálogo</h2><span className="text-sm text-[var(--muted)]">{catalogue.length} produtos</span></div>
      {error ? <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar os produtos. Confirme se as migrations foram aplicadas.</p> : catalogue.length ? <ProductCatalogueSearch entries={catalogue.map((product) => ({
        id: product.id,
        name: product.name,
        category: product.product_categories?.[0]?.name,
        row: <tr key={product.id} className="border-b last:border-0"><th scope="row" className="px-4 py-3 font-normal"><span className="flex items-center gap-3"><ProductThumbnail imageUrl={product.image_url} name={product.name} size="sm" /><span className="font-medium">{product.name}</span></span>{isAdmin && <div className="mt-1"><ProductEditDialog categories={categories ?? []} suppliers={suppliers ?? []} product={product} stock={warehouseError || positionsError || !machines ? null : { warehouseQuantity: warehouseByProduct.get(product.id) ?? 0, positions: positionsByProduct.get(product.id) ?? [] }} /></div>}</th><td className="px-4 py-3">{product.product_categories?.[0]?.name ?? "—"}</td><td className="px-4 py-3">{purchaseCost.format(Number(product.average_cost_ex_vat))}{product.has_volta && <span className="mt-1 block whitespace-nowrap text-xs text-[var(--brand)]">{purchaseCost.format(purchaseCostWithVolta(product.average_cost_ex_vat, true))} com VOLTA (+{purchaseCost.format(VOLTA_DEPOSIT)})</span>}</td><td className="px-4 py-3 font-medium">{euro.format(product.sale_price_gross)}</td><td className="px-4 py-3">{product.vat_rate}%</td><td className="px-4 py-3">{product.active ? "Ativo" : "Inativo"}</td></tr>,
      }))} /> : <p className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-8 text-center text-sm text-[var(--muted)]">Ainda não há produtos. Cria o primeiro produto para começar a gerir stock.</p>}
    </section>
    {isAdmin && <section className="mt-7"><h2 className="mb-3 text-lg font-semibold">Novo produto</h2>{categories?.length ? <ProductForm categories={categories} suppliers={suppliers ?? []} /> : <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Execute a migration da Fase 2 para criar as categorias iniciais.</p>}</section>}
    {isAdmin && removed.length > 0 && <details className="mt-8 rounded-2xl border border-[var(--line)] bg-white p-4">
      <summary className="cursor-pointer font-semibold">Produtos eliminados ({removed.length})</summary>
      <p className="mt-2 text-sm text-[var(--muted)]">O histórico mantém-se. Ao restaurar, a ficha volta ao catálogo como inativa.</p>
      <ul className="mt-3 divide-y divide-[var(--line)]">
        {removed.map(product => <li key={product.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>{product.name}</span><ProductRemovalControl id={product.id} name={product.name} restore />
        </li>)}
      </ul>
    </details>}
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Preços por máquina</h2>
      {isAdmin && <div className="mb-4"><MachinePriceForm machines={machines ?? []} products={activeProducts} /></div>}
      {machinePrices?.length ? <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-white"><table className="w-full min-w-[480px] text-left text-sm"><thead className="border-b border-[var(--line)] bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Máquina</th><th className="px-4 py-3">Produto</th><th className="px-4 py-3 text-right">Preço com IVA</th></tr></thead><tbody>{machinePrices.map((price) => { const product = price.products?.[0]; return <tr key={price.id} className="border-b last:border-0"><td className="px-4 py-3">{price.machines?.[0]?.name ?? "Máquina"}</td><td className="px-4 py-3"><span className="flex items-center gap-3"><ProductThumbnail imageUrl={product?.image_url} name={product?.name ?? "Produto"} size="xs" />{product?.name ?? "Produto"}</span></td><td className="px-4 py-3 text-right font-medium">{euro.format(price.sale_price_gross)}</td></tr>; })}</tbody></table></div> : <p className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-6 text-center text-sm text-[var(--muted)]">Não há preços específicos por máquina; aplicam-se os preços base dos produtos.</p>}
    </section>
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Histórico de preços</h2>
      {priceHistory?.length ? <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-white"><table className="w-full min-w-[600px] text-left text-sm"><thead className="border-b border-[var(--line)] bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Data</th><th className="px-4 py-3">Produto</th><th className="px-4 py-3">Âmbito</th><th className="px-4 py-3 text-right">Preço com IVA</th></tr></thead><tbody>{priceHistory.map((item) => { const product = item.products?.[0]; return <tr key={item.id} className="border-b last:border-0"><td className="px-4 py-3">{new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" }).format(new Date(item.changed_at))}</td><td className="px-4 py-3"><span className="flex items-center gap-3"><ProductThumbnail imageUrl={product?.image_url} name={product?.name ?? "Produto"} size="xs" />{product?.name ?? "Produto"}</span></td><td className="px-4 py-3">{item.machines?.[0]?.name ?? "Preço base"}</td><td className="px-4 py-3 text-right">{euro.format(item.sale_price_gross)}</td></tr>; })}</tbody></table></div> : <p className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-6 text-center text-sm text-[var(--muted)]">As alterações de preço serão registadas aqui.</p>}
    </section>
  </main>;
}
