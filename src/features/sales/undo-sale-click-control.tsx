"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { undoMachineSaleClick } from "@/features/sales/actions";

export function UndoSaleClickControl({ saleId, productName, position, dark }: { saleId: string; productName: string; position: string | null; dark: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  function undo() {
    if (busy.current || done) return;
    busy.current = true;
    setError("");
    startTransition(async () => {
      try {
        const result = await undoMachineSaleClick(saleId);
        if (result) {
          setError(result);
          return;
        }
        setDone(true);
        router.refresh();
      } catch {
        setError("Não foi possível confirmar a anulação. Atualize o histórico antes de repetir.");
      } finally {
        busy.current = false;
      }
    });
  }

  return <div className="mt-3 space-y-2">
    {done ? <p role="status" className={dark ? "text-sm text-emerald-200" : "text-sm text-emerald-800"}>Clique anulado.</p> : confirming ?
      <div className="flex flex-wrap items-center gap-2">
        <p className="w-full text-sm">Anular 1 unidade de {productName}{position ? ` da posição ${position}` : ""}? O stock será corrigido de acordo com o movimento original.</p>
        <button type="button" disabled={pending} onClick={undo} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{pending ? "A anular…" : "Confirmar anulação"}</button>
        <button type="button" disabled={pending} onClick={() => {setConfirming(false); setError("");}} className={`rounded-lg border px-3 py-2 text-sm ${dark ? "border-neutral-500 text-white" : "border-slate-300 text-slate-700"}`}>Cancelar</button>
      </div> :
      <button type="button" onClick={() => setConfirming(true)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${dark ? "border-red-300 text-red-200" : "border-red-300 text-red-700"}`}>Anular 1 venda</button>}
    {error && <p role="alert" className={dark ? "text-sm text-red-200" : "text-sm text-red-700"}>{error}</p>}
  </div>;
}
