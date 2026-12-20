"use client";

import { useState } from "react";
import { ProductForm, type ExistingProduct } from "@/features/products/product-form";
import { ProductRemovalControl } from "@/features/products/product-removal-control";
import { DirectStockEditor, type ProductStock } from "@/features/inventory/direct-stock-editor";
import { ProductPriceHistory } from "@/features/products/product-price-history";
import { ProductThumbnail } from "@/components/product-thumbnail";

type Choice = { id: string; name: string };
type Mode = "edit" | "duplicate";

export function ProductEditDialog({ categories, suppliers, product, stock }: { categories: Choice[]; suppliers: Choice[]; product: ExistingProduct; stock: ProductStock | null }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const titleId = `product-action-${product.id}`;
  const buttonClass = "rounded-lg px-2 py-1 text-sm font-medium text-[var(--brand)] hover:bg-emerald-50";
  return <>
    <div className="flex flex-wrap gap-1">
      <button type="button" onClick={() => setMode("edit")} aria-haspopup="dialog" className={buttonClass}>Editar</button>
      <button type="button" onClick={() => setMode("duplicate")} aria-haspopup="dialog" aria-label={`Duplicar ${product.name}`} className={buttonClass}>Duplicar</button>
    </div>
    {mode && <div className="fixed inset-0 z-20 overflow-y-auto bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setMode(null); }} onKeyDown={(event) => { if (event.key === "Escape") setMode(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className="mx-auto my-8 max-w-3xl rounded-2xl bg-white p-4 shadow-xl sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 id={titleId} className="flex items-center gap-3 text-lg font-semibold">
            <ProductThumbnail imageUrl={product.image_url} name={product.name} size="md" />
            {mode === "duplicate" ? "Duplicar" : "Editar"} {product.name}
          </h2>
          <button type="button" onClick={() => setMode(null)} className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-medium">Fechar</button>
        </div>
        {mode === "duplicate" && <p className="mb-3 text-sm text-[var(--muted)]">Altera o nome e escolhe a foto da variante. A cópia não leva a foto original, stock nem preços específicos por máquina.</p>}
        {mode === "edit" && <div className="mb-4 space-y-3"><ProductPriceHistory productId={product.id} /><DirectStockEditor productId={product.id} stock={stock} /></div>}
        <ProductForm key={mode} categories={categories} suppliers={suppliers} {...(mode === "duplicate" ? { template: product } : { product })} />
        {mode === "edit" && <ProductRemovalControl id={product.id} name={product.name} />}
      </section>
    </div>}
  </>;
}
