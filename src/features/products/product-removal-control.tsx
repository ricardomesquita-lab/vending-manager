"use client";

import { useState } from "react";
import { setProductRemoved } from "@/features/products/actions";

export function ProductRemovalControl({ id, name, restore = false }: { id: string; name: string; restore?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setPending(true);
    setError("");
    try {
      const result = await setProductRemoved(id, !restore);
      if (result) setError(result);
      else window.location.reload();
    } catch {
      setError(restore ? "Não foi possível restaurar o produto." : "Não foi possível eliminar o produto.");
    } finally {
      setPending(false);
    }
  }

  const red = "rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50";
  if (restore) return <div>
    <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-1 text-sm font-medium disabled:opacity-50" onClick={() => void submit()} disabled={pending}>{pending ? "A restaurar…" : "Restaurar"}</button>
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
  </div>;

  return <div className="mt-5 border-t border-[var(--line)] pt-4">
    {!confirm ? <button type="button" className={red} onClick={() => setConfirm(true)}>Eliminar produto</button> : <>
      <p className="text-sm font-semibold">Eliminar «{name}» do catálogo?</p>
      <p className="mt-1 text-sm text-[var(--muted)]">O histórico fica intacto. Podes restaurar a ficha em Produtos eliminados.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={red} disabled={pending} onClick={() => void submit()}>{pending ? "A eliminar…" : "Confirmar eliminação"}</button>
        <button type="button" className="rounded-xl border border-[var(--line)] px-4 py-2 text-sm font-medium" disabled={pending} onClick={() => { setError(""); setConfirm(false); }}>Cancelar</button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </>}
  </div>;
}
