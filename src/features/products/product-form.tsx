"use client";

import { useState } from "react";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { createProduct, updateProduct } from "@/features/products/actions";

import { saleMargin, suggestedSalePrice } from "@/features/products/sale-margin.mjs";
import { purchaseCost, purchaseCostWithVolta, VOLTA_DEPOSIT } from "@/features/products/volta.mjs";

const marginPercentage = new Intl.NumberFormat("pt-PT", { style: "percent", maximumFractionDigits: 1 });

type Choice = { id: string; name: string };
export type ExistingProduct = { id: string; name: string; category_id: string; description: string; preferred_supplier_id: string | null; vat_rate: number; sale_price_gross: number; average_cost_ex_vat: number; warehouse_minimum: number; has_volta: boolean; active: boolean; image_url?: string | null };

async function compressProductImage(file: File): Promise<File> {
  if (file.size > 20 * 1024 * 1024) throw new Error("A foto original não pode exceder 20 MB.");
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível preparar a foto neste dispositivo.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Não foi possível preparar a foto.")), "image/jpeg", 0.82));
  if (blob.size > 3 * 1024 * 1024) throw new Error("A foto continua demasiado grande depois da otimização. Escolha outra imagem.");
  const baseName = file.name.replace(/\.[^.]+$/, "") || "produto";
  return new File([blob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

type ProductFormProps = { categories: Choice[]; suppliers: Choice[] } & (
  | { product?: ExistingProduct; template?: never }
  | { template: ExistingProduct; product?: never }
);

export function ProductForm({ categories, suppliers, product, template }: ProductFormProps) {
  const initial = product ?? template;
  const name = template ? template.name.slice(0, 142).trimEnd() + " (cópia)" : product?.name;
  const unavailableCategory = initial?.category_id && !categories.some(item => item.id === initial.category_id);
  const unavailableSupplier = initial?.preferred_supplier_id && !suppliers.some(item => item.id === initial.preferred_supplier_id);
  const [error, setError] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [hasVolta, setHasVolta] = useState(initial?.has_volta ?? false);
  const [baseCost, setBaseCost] = useState(String(initial?.average_cost_ex_vat ?? 0));
  const [salePrice, setSalePrice] = useState(String(initial?.sale_price_gross ?? ""));
  const [vatRate, setVatRate] = useState(String(initial?.vat_rate ?? 23));
  const margin = saleMargin(salePrice, vatRate, baseCost);
  const suggested = suggestedSalePrice(baseCost);
  const validCost = baseCost !== "" && Number.isFinite(Number(baseCost)) && Number(baseCost) >= 0;
  return (
    <form className="grid gap-4 rounded-2xl border border-[var(--line)] bg-white p-5 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault(); setError(""); const formData = new FormData(event.currentTarget); setPending(true);
      void (async () => {
        try {
          const photo = formData.get("product_image");
          if (photo instanceof File && photo.size > 0) formData.set("product_image", await compressProductImage(photo));
          const result = product ? await updateProduct(product.id, formData) : await createProduct(formData);
          if (result) setError(result); else window.location.reload();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Não foi possível guardar o produto.");
        } finally {
          setPending(false);
        }
      })();
    }}>
      <label className="text-sm font-medium">Nome<input name="name" required maxLength={150} defaultValue={name} className="field" /></label>
      <label className="text-sm font-medium">Foto do produto (opcional)<input name="product_image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; setPhotoPreview(file ? URL.createObjectURL(file) : null); }} className="field file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2" /><span className="mt-1 block text-xs font-normal text-[var(--muted)]">Escolha uma foto do computador ou telemóvel. A imagem é otimizada automaticamente antes de guardar.{product?.image_url ? " Já existe uma foto; só será substituída se escolher outra." : ""}</span>{(photoPreview || product?.image_url) && <span className="mt-2 flex items-center gap-2"><ProductThumbnail imageUrl={photoPreview ?? product?.image_url} name={product?.name ?? "Novo produto"} size="md" /><span className="text-xs font-normal">Pré-visualização da foto</span></span>}</label>
      <label className="text-sm font-medium">Categoria<select name="category_id" required defaultValue={initial?.category_id ?? ""} className="field"><option value="" disabled>Escolher categoria</option>{unavailableCategory && <option value={initial?.category_id}>Categoria atual (inativa)</option>}{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="text-sm font-medium">Fornecedor preferencial<select name="preferred_supplier_id" defaultValue={initial?.preferred_supplier_id ?? ""} className="field"><option value="">Sem fornecedor definido</option>{unavailableSupplier && <option value={initial?.preferred_supplier_id ?? ""}>Fornecedor atual (inativo)</option>}{suppliers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="text-sm font-medium">
        Preço de compra sem IVA (€)
        <input name="average_cost_ex_vat" type="number" min="0" max="99999999.9999" step="0.0001" value={baseCost} onChange={(event) => setBaseCost(event.target.value)} required className="field" />
        <span className="mt-1 block text-xs font-normal text-[var(--muted)]">Preço por unidade, sem incluir o depósito VOLTA.</span>
      </label>
      <div className="rounded-xl border border-[var(--line)] p-3 sm:col-span-2">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={hasVolta} onChange={(event) => setHasVolta(event.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />
          Embalagem com sistema VOLTA
        </label>
        <input type="hidden" name="has_volta" value={hasVolta ? "on" : "off"} />
        <p className="mt-1 text-xs text-[var(--muted)]">Assinala apenas se a embalagem tiver o símbolo VOLTA.</p>
        <div aria-live="polite">
          {hasVolta && <div className="mt-2 text-sm">
            <p>Depósito por embalagem: +{purchaseCost.format(VOLTA_DEPOSIT)}</p>
            {validCost && <p className="font-semibold">Custo sem IVA + depósito: {purchaseCost.format(purchaseCostWithVolta(baseCost, true))}</p>}
          </div>}
        </div>
      </div>
      <label className="text-sm font-medium">IVA (%)<input name="vat_rate" type="number" min="0" max="100" step="0.01" value={vatRate} onChange={(event) => setVatRate(event.target.value)} required className="field" /></label>
      <label className="text-sm font-medium">
        Preço de venda com IVA (€)
        <input name="sale_price_gross" type="number" min="0" step="0.01" value={salePrice} onChange={(event) => setSalePrice(event.target.value)} required className="field" />
        {hasVolta && <span className="mt-1 block text-xs font-normal text-[var(--muted)]">Não incluas aqui os {purchaseCost.format(VOLTA_DEPOSIT)} do depósito VOLTA.</span>}
      </label>
      <div className="rounded-xl border border-[var(--line)] bg-slate-50 p-3 sm:col-span-2">
        <p className="text-sm font-medium">Margem de venda por unidade com IVA</p>
        <div aria-live="polite">
          {margin ? <>
            <p className={`mt-1 text-lg font-semibold ${margin.perUnit < 0 ? "text-red-700" : "text-[var(--brand)]"}`}>
              {purchaseCost.format(margin.perUnit)}{margin.fraction !== null && <> · {marginPercentage.format(margin.fraction)}</>}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Venda com IVA ({purchaseCost.format(margin.grossSale)}) menos compra com IVA ({purchaseCost.format(margin.grossPurchase)}), usando a taxa indicada na ficha para a compra. Não inclui o depósito VOLTA nem outras despesas.</p>
          </> : <p className="mt-1 text-sm text-[var(--muted)]">Preenche os preços e o IVA para ver a margem.</p>}
        </div>
      </div>
      <div className="rounded-xl border border-[var(--line)] bg-slate-50 p-3 sm:col-span-2">
        <p className="text-sm font-medium">Preço de venda sugerido</p>
        <div aria-live="polite">
          {suggested === null
            ? <p className="mt-1 text-sm text-[var(--muted)]">Preenche o preço de compra sem IVA para ver a sugestão.</p>
            : <p className="mt-1 text-lg font-semibold text-[var(--brand)]">{purchaseCost.format(suggested)}</p>}
        </div>
        <p className="mt-1 text-xs text-[var(--muted)]">Preço de compra sem IVA × 2,4. É só uma referência e não inclui o depósito VOLTA.</p>
      </div>
      <label className="text-sm font-medium">Stock mínimo no armazém<input name="warehouse_minimum" type="number" min="0" step="1" defaultValue={initial?.warehouse_minimum ?? 0} required className="field" /></label>
      <label className="text-sm font-medium sm:col-span-2">Descrição (opcional)<textarea name="description" rows={2} maxLength={1000} defaultValue={initial?.description ?? ""} className="field h-auto py-3" /></label>
      {initial && <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="active" defaultChecked={initial.active} className="h-4 w-4 accent-[var(--brand)]" /> Produto ativo</label>}
      {template && <input type="hidden" name="active_present" value="on" />}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><button disabled={pending || (categories.length === 0 && !unavailableCategory)} className="rounded-xl bg-[var(--brand)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? "A guardar…" : product ? "Guardar alterações" : template ? "Criar produto duplicado" : "Criar produto"}</button></div>
    </form>
  );
}
