"use client";

import { useId, useState } from "react";
import { getProductPriceHistory, type ProductPriceEntry } from "@/features/products/price-history-actions";

const euro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const dateFormat = new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" });

export function ProductPriceHistory({ productId }: { productId: string }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<ProductPriceEntry[]>([]);
  const [error, setError] = useState("");

  async function load() {
    setOpen(true);
    setLoading(true);
    setError("");
    setEntries([]);
    try {
      const result = await getProductPriceHistory(productId);
      if ("error" in result) setError(result.error);
      else setEntries(result.entries);
    } catch {
      setError("Não foi possível carregar o histórico de preços.");
    } finally { setLoading(false); }
  }

  return <div>
    <button type="button" aria-controls={panelId} aria-expanded={open} className="rounded-xl border border-[var(--line)] px-4 py-2 text-sm font-semibold text-[var(--brand)] hover:bg-emerald-50"
      onClick={() => { if (open) setOpen(false); else if (loading) setOpen(true); else void load(); }}>
      {open ? "Ocultar histórico de preços" : "Ver histórico de preços"}
    </button>
    <section id={panelId} hidden={!open} aria-label="Histórico de preços deste produto" className="mt-2 rounded-xl border border-[var(--line)]">
      {open && (loading ? <p role="status" className="p-3 text-sm text-slate-600">A carregar histórico…</p>
        : error ? <div className="flex flex-wrap items-center gap-2 p-3 text-sm"><p role="alert" className="text-red-700">{error}</p><button type="button" className="font-semibold text-[var(--brand)] underline" onClick={() => void load()}>Tentar novamente</button></div>
        : !entries.length ? <p className="p-3 text-sm text-slate-600">Ainda não há preços de venda registados neste histórico.</p>
        : <div className="max-h-72 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-100 text-xs text-slate-700"><tr>
              <th scope="col" className="px-2 py-2 sm:px-3">Data</th>
              <th scope="col" className="px-2 py-2 sm:px-3">Âmbito</th>
              <th scope="col" className="px-2 py-2 text-right sm:px-3">Preço de venda c/ IVA</th>
            </tr></thead>
            <tbody>{entries.map((item) => <tr key={item.id} className="border-t border-slate-200">
              <td className="px-2 py-2 sm:px-3"><time dateTime={item.changedAt}>{dateFormat.format(new Date(item.changedAt))}</time></td>
              <td className="px-2 py-2 sm:px-3">{item.scope}</td>
              <td className="whitespace-nowrap px-2 py-2 text-right font-medium sm:px-3">{euro.format(item.priceGross)}</td>
            </tr>)}</tbody>
          </table>
        </div>)}
    </section>
  </div>;
}
