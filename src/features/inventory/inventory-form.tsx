"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { registerInventoryCount } from "@/features/inventory/actions";

type Product = { id: string; name: string; image_url?: string | null };
type Machine = { id: string; name: string };
type Line = { product_id: string; quantity_counted: string };
const emptyLine = (): Line => ({ product_id: "", quantity_counted: "" });

type CountScope = "warehouse" | "machine";
const warehouseJustifications = ["Stock inicial", "Atualização por reposição", "Retirada por Data Expirada"] as const;

export function InventoryJustificationField({ scope }: { scope: CountScope }) {
  return <label className="block text-sm font-medium">Justificação da contagem
    {scope === "warehouse" ? <select name="justification" required defaultValue="" className="field">
      <option value="" disabled>Escolher justificação</option>
      {warehouseJustifications.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
    </select> : <textarea name="justification" required minLength={3} maxLength={1000} rows={2} className="field h-auto py-3" placeholder="Ex.: contagem física de rotina" />}
  </label>;
}

export function InventoryForm({ products, machines, isAdmin }: { products: Product[]; machines: Machine[]; isAdmin: boolean }) {
  const router = useRouter();
  const [scope, setScope] = useState<CountScope>("warehouse");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  return <form className="space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5" onSubmit={(event) => {
    event.preventDefault(); setError(""); setNotice("");
    const element = event.currentTarget;
    const form = new FormData(element);
    const entries = lines.filter((line) => line.product_id && line.quantity_counted !== "");
    form.set("lines_json", JSON.stringify(entries.map((line) => ({ product_id: line.product_id, quantity_counted: Number(line.quantity_counted) }))));
    startTransition(async () => {
      try {
        const result = await registerInventoryCount(form);
        if (result) { setError(result); return; }
        element.reset();
        setLines([emptyLine()]);
        setNotice(isAdmin ? "Contagem confirmada. O stock foi atualizado." : "Contagem registada, pendente de autorização.");
        router.refresh();
      } catch {
        setError("Não foi possível confirmar a contagem. Consulte o histórico antes de voltar a tentar.");
      }
    });
  }}>
    <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium">Local da contagem<select name="scope" value={scope} onChange={(event) => setScope(event.target.value as CountScope)} className="field"><option value="warehouse">Armazém</option><option value="machine">Máquina</option></select></label>{scope === "machine" && <label className="text-sm font-medium">Máquina<select name="machine_id" required defaultValue="" className="field"><option value="" disabled>Escolher máquina</option>{machines.map((machine) => <option key={machine.id} value={machine.id}>{machine.name}</option>)}</select></label>}</div>
    <InventoryJustificationField scope={scope} />
    <div className="space-y-3">{lines.map((line, index) => { const selectedProduct = products.find((product) => product.id === line.product_id); return <div key={index} className="grid items-end gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_9rem_auto]"><label className="text-sm font-medium">Produto<select required value={line.product_id} onChange={(event) => setLines((current) => current.map((item, row) => row === index ? { ...item, product_id: event.target.value } : item))} className="field"><option value="" disabled>Escolher produto</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>{selectedProduct && <span className="mt-2 flex items-center gap-2"><ProductThumbnail imageUrl={selectedProduct.image_url} name={selectedProduct.name} size="xs" /><span className="text-xs font-normal">{selectedProduct.name}</span></span>}</label><label className="text-sm font-medium">Quantidade contada<input required type="number" min="0" step="1" value={line.quantity_counted} onChange={(event) => setLines((current) => current.map((item, row) => row === index ? { ...item, quantity_counted: event.target.value } : item))} className="field" /></label><button type="button" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((_, row) => row !== index))} aria-label="Remover linha" className="mb-0.5 h-11 rounded-xl border border-[var(--line)] px-3 text-slate-600 disabled:opacity-40">×</button></div>; })}</div>
    <button type="button" onClick={() => setLines((current) => [...current, emptyLine()])} className="rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm font-medium">+ Adicionar produto</button>
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div><button disabled={pending || !products.length || (scope === "machine" && !machines.length)} className="rounded-xl bg-[var(--brand)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? "A confirmar…" : "Confirmar contagem"}</button></div>
  </form>;
}
