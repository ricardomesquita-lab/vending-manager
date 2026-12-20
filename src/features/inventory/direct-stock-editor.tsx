"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { correctDirectStock } from "@/features/inventory/actions";

export type StockPosition = {
  id: string;
  machineName: string;
  selectionCode: string;
  quantity: number;
  capacity: number;
};

export type ProductStock = {
  warehouseQuantity: number;
  positions: StockPosition[];
};

export function DirectStockEditor({ productId, stock, showEmptyPositions = true }: {
  productId: string;
  stock: ProductStock | null;
  showEmptyPositions?: boolean;
}) {
  return <section aria-label="Correção de stock" className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 sm:p-4">
    <h3 className="font-semibold text-emerald-950">Corrigir stock</h3>
    <p className="text-sm text-slate-700">Indica a quantidade final em cada local. Não regista vendas nem transfere stock.</p>
    {stock ? <>
      <StockRow productId={productId} current={stock.warehouseQuantity} label="Armazém" />
      {stock.positions.map((position) => <StockRow key={position.id} productId={productId} current={position.quantity}
        label={`${position.machineName} · Posição ${position.selectionCode}`} position={position} />)}
      {!stock.positions.length && showEmptyPositions && <p className="text-sm text-slate-600">Este produto não está associado a nenhuma posição de máquina ativa.</p>}
    </> : <p className="text-sm text-amber-900">Não foi possível carregar os saldos. Atualiza a página antes de fazer uma correção.</p>}
  </section>;
}

function StockRow({ productId, current, label, position }: {
  productId: string;
  current: number;
  label: string;
  position?: StockPosition;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<{ value: string; expected: number } | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const value = draft?.value ?? String(current);
  const stale = draft !== null && draft.expected !== current;
  const isValid = /^\d+$/.test(value) && Number(value) <= (position?.capacity ?? 2147483647);
  const changed = isValid && Number(value) !== current;

  return <form className="rounded-lg border border-slate-200 bg-white p-2" onSubmit={async (event) => {
    event.preventDefault();
    if (pending || stale || !changed || !draft) return;
    setMessage(null);
    setPending(true);
    const formData = new FormData();
    formData.set("product_id", productId);
    if (position) formData.set("slot_id", position.id);
    formData.set("quantity_before", String(draft.expected));
    formData.set("quantity_counted", value);
    try {
      const error = await correctDirectStock(formData);
      setMessage(error ? { error: true, text: error } : { error: false, text: `Stock guardado: ${Number(value)} un.` });
      if (!error) setDraft(null);
      router.refresh();
    } catch {
      setMessage({ error: true, text: "Não foi possível confirmar a gravação. Atualiza a ficha antes de repetir." });
      router.refresh();
    } finally { setPending(false); }
  }}>
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-[7rem] flex-1 text-sm font-medium">
        <span className="block">{label}{position && <span className="ml-1 text-xs font-normal text-slate-500">(máx. {position.capacity})</span>}</span>
        <input aria-label={`Quantidade em ${label}`} className="field max-w-36" type="number" inputMode="numeric" min="0"
          max={position?.capacity ?? 2147483647} step="1" required value={value} disabled={pending}
          onChange={(event) => { setMessage(null); setDraft({ value: event.target.value, expected: current }); }} />
      </label>
      <button type="submit" disabled={!changed || pending || stale} aria-label={`Guardar stock em ${label}`}
        className="min-h-10 rounded-xl bg-[var(--brand)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {pending ? "A guardar…" : "Guardar stock"}
      </button>
    </div>
    {stale && <p role="alert" className="mt-1 text-sm text-amber-900">O saldo passou para {current} un. Confirma a quantidade antes de guardar.</p>}
    {message && <p role={message.error ? "alert" : "status"} className={`mt-1 text-sm ${message.error ? "text-red-700" : "text-emerald-800"}`}>{message.text}</p>}
  </form>;
}
