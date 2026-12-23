"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Maximize, Minimize } from "lucide-react";
import { DirectStockEditor } from "@/features/inventory/direct-stock-editor";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { registerMachineSlotSale, replenishMachineSlot, saveMachineSlot } from "@/features/machines/actions";

export type MachineSlot = {
  id: string;
  machine_id: string;
  selection_code: string;
  product_id: string | null;
  quantity: number;
  capacity: number;
  active: boolean;
  product: { id: string; name: string; sale_price_gross: number; active: boolean; image_url?: string | null } | null;
  warehouse_quantity?: number;
};
export type SlotProduct = { id: string; name: string; sale_price_gross: number; active: boolean; image_url?: string | null; warehouse_quantity?: number };
type Mode = "sale" | "replenishment";
const euro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const slotSalePrice = (slot: MachineSlot) => slot.product?.sale_price_gross ?? null;
const localToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const layouts: Record<string, string[][]> = {
  M1: [["21", "22", "23", "24", "25", "26"], ["41", "43", "44", "45"], ["51", "52", "53", "54", "55", "56"]],
  M2: [["11", "13", "15", "17"], ["21", "22", "23", "24", "25", "26", "27", "28"], ["31", "33", "35", "37"], ["41", "43", "45", "47"], ["51", "52", "53", "54", "55", "56", "57", "58"], ["61", "62", "63", "64", "65", "66", "67"]],
  M3: [["11", "12", "13"], ["21", "22", "23", "24", "25", "26"], ["31", "32", "33", "34", "35", "36"], ["41", "42", "43", "44", "45", "46"], ["51", "52", "53", "54", "55", "56"], ["61", "62", "63", "64", "65"]],
};

export function MachineSlotMap({
  machineId,
  machineCode,
  slots,
  products,
  mode,
  isAdmin = false,
  saleDate,
  stockUnavailable = false,
}: {
  machineId: string;
  machineCode: string;
  slots: MachineSlot[];
  products: SlotProduct[];
  mode: Mode;
  isAdmin?: boolean;
  saleDate?: string;
  stockUnavailable?: boolean;
}) {
  const router = useRouter();
  const [fullscreen, setFullscreen] = useState<"native" | "dialog" | null>(null);
  const surfaceRef = useRef<HTMLElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const detailsRef = useRef<HTMLElement>(null);
  const restoreFocus = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [capacity, setCapacity] = useState("10");
  const [productId, setProductId] = useState("");
  const [slotCode, setSlotCode] = useState("");
  const [saleDay, setSaleDay] = useState(saleDate || localToday());
  const saleBusy = useRef(false);
  const [salePending, startSaleTransition] = useTransition();
  const restockBusy = useRef(false);
  const [restockPending, startRestockTransition] = useTransition();
  const [restockFeedback, setRestockFeedback] = useState<{ slotId: string; state: "saving" | "success" | "error"; message: string } | null>(null);
  const [saleFeedback, setSaleFeedback] = useState<{ slotId: string; state: "saving" | "success" | "error"; message: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    function syncFullscreen() {
      if (document.fullscreenElement === surfaceRef.current) setFullscreen("native");
      else setFullscreen((current) => current === "native" ? null : current);
    }
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    if (fullscreen === "dialog" && dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal();
    }
    if (fullscreen) closeButtonRef.current?.focus({ preventScroll: true });
    else if (restoreFocus.current) {
      openButtonRef.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [fullscreen]);

  async function enterFullscreen() {
    restoreFocus.current = true;
    const surface = surfaceRef.current;
    try {
      if (surface?.requestFullscreen && document.fullscreenEnabled) {
        await surface.requestFullscreen();
        return;
      }
    } catch {
      // Some mobile browsers and embedded app windows disallow browser fullscreen.
    }
    setFullscreen("dialog");
  }

  function exitFullscreen() {
    if (fullscreen === "native") {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      dialogRef.current?.close();
    }
  }

  const slotsWithProducts = useMemo(() => slots.map((slot) => {
    const fallbackProduct = products.find((product) => product.id === slot.product_id) ?? null;
    const linkedProduct = slot.product;
    return {
      ...slot,
      product: linkedProduct
        ? { ...fallbackProduct, ...linkedProduct, image_url: linkedProduct.image_url ?? fallbackProduct?.image_url ?? null }
        : fallbackProduct,
    };
  }), [slots, products]);
  const slotByCode = useMemo(() => new Map(slotsWithProducts.map((slot) => [slot.selection_code, slot])), [slotsWithProducts]);
  const shelfCodes = layouts[machineCode] ?? [];
  const shelfRows = shelfCodes.map((codes) => codes.map((code) => slotByCode.get(code) ?? null));
  const visibleCodes = new Set(shelfCodes.flat());
  const extraSlots = slotsWithProducts.filter((slot) => !visibleCodes.has(slot.selection_code));
  const visibleSlots = shelfRows.flatMap((row) => row).filter((slot): slot is MachineSlot => Boolean(slot));
  const selected = slotsWithProducts.find((slot) => slot.id === selectedId) ?? null;
  const configured = visibleSlots.filter((slot) => slot.active && (mode === "sale" ? Boolean(slot.product?.active && slot.product_id) : Boolean(slot.product_id))).length;
  const totalQuantity = visibleSlots.reduce((sum, slot) => sum + slot.quantity, 0);
  const positionCount = shelfCodes.reduce((sum, row) => sum + row.length, 0);

  function submit(action: (formData: FormData) => Promise<string | null>, values: Record<string, string>, success: string) {
    setError(""); setNotice("");
    const formData = new FormData();
    for (const [key, value] of Object.entries(values)) formData.set(key, value);
    startTransition(() => { void (async () => {
      try {
        const result = await action(formData);
        if (result) setError(result);
        else { setNotice(success); if (fullscreen) router.refresh(); else window.location.reload(); }
      } catch { setError("Não foi possível guardar a operação. Verifique a ligação e tente novamente."); }
    })(); });
  }

  function sellOne(slot: (typeof slotsWithProducts)[number]) {
    if (saleBusy.current || salePending || restockBusy.current || restockPending || pending || !slot.active || !slot.product?.active || !slot.product_id) return;
    const fail = (message: string) => setSaleFeedback({ slotId: slot.id, state: "error", message });
    if (!saleDay) { fail("Indique a data da venda."); return; }
    if (slot.quantity < 1) { fail(`A posição ${slot.selection_code} não tem unidades para vender.`); return; }

    const formData = new FormData();
    formData.set("machine_id", machineId);
    formData.set("sale_date", saleDay);
    formData.set("request_key", crypto.randomUUID());
    formData.set("lines_json", JSON.stringify([{ slot_id: slot.id, quantity: 1 }]));

    saleBusy.current = true;
    setSaleFeedback({ slotId: slot.id, state: "saving", message: `Posição ${slot.selection_code}: a registar venda…` });
    startSaleTransition(async () => {
      try {
        const result = await registerMachineSlotSale(formData);
        if (result) fail(result);
        else {
          setSaleFeedback({ slotId: slot.id, state: "success", message: `Posição ${slot.selection_code}: 1 un. de ${slot.product!.name} vendida.` });
        }
        router.refresh();
      } catch {
        fail("Não foi possível confirmar o resultado da venda. Verifique o histórico antes de repetir.");
        router.refresh();
      } finally {
        saleBusy.current = false;
      }
    });
  }

  function replenishOne(slot: (typeof slotsWithProducts)[number]) {
    if (restockBusy.current || restockPending || saleBusy.current || salePending || pending || !slot.active || !slot.product?.active || !slot.product_id) return;
    const fail = (message: string) => setRestockFeedback({ slotId: slot.id, state: "error", message });
    if (stockUnavailable) { fail("Não foi possível consultar o stock do armazém."); return; }
    if (slot.quantity >= slot.capacity) { fail(`A posição ${slot.selection_code} já está cheia.`); return; }
    const available = slot.warehouse_quantity ?? products.find((item) => item.id === slot.product_id)?.warehouse_quantity ?? 0;
    if (available < 1) { fail(`Não há stock no armazém para repor a posição ${slot.selection_code}.`); return; }
    const formData = new FormData();
    formData.set("slot_id", slot.id);
    formData.set("quantity", "1");
    formData.set("request_key", crypto.randomUUID());
    formData.set("notes", `Reposição na posição ${slot.selection_code}`);
    restockBusy.current = true;
    setRestockFeedback({ slotId: slot.id, state: "saving", message: `Posição ${slot.selection_code}: a repor…` });
    startRestockTransition(async () => {
      try {
        const result = await replenishMachineSlot(formData);
        if (result) fail(result);
        else setRestockFeedback({ slotId: slot.id, state: "success", message: `Posição ${slot.selection_code}: 1 un. de ${slot.product!.name} reposta.` });
        router.refresh();
      } catch {
        fail("Não foi possível confirmar a reposição. Verifique o histórico antes de repetir.");
        router.refresh();
      } finally {
        restockBusy.current = false;
      }
    });
  }

  function tapSlot(slot: (typeof slotsWithProducts)[number] | null) {
    if (!slot) return;
    if (mode === "sale") {
      sellOne(slot);
      return;
    }
    if (slot.product_id && slot.product?.active) {
      replenishOne(slot);
      return;
    }
    editSlot(slot);
  }

  function editSlot(slot: (typeof slotsWithProducts)[number]) {
    if (saleBusy.current || restockBusy.current || salePending || restockPending || pending) return;
    setSelectedId(slot.id);
    setProductId(slot.product_id ?? "");
    setSlotCode(slot.selection_code);
    setCapacity(String(slot.capacity));
    setQuantity("1");
    setError("");
    setNotice("");
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ block: "start" }));
    }
  }

  function refill() {
    if (!selected || pending || restockBusy.current || restockPending || salePending) return;
    submit(replenishMachineSlot, {
      slot_id: selected.id,
      quantity,
      request_key: crypto.randomUUID(),
      notes: `Reposição na posição ${selected.selection_code}`,
    }, `Posição ${selected.selection_code} reposta.`);
  }

  function saveAssignment() {
    if (!selected) return;
    submit(saveMachineSlot, {
      machine_id: machineId,
      selection_code: selected.selection_code,
      slot_id: selected.id,
      new_selection_code: slotCode,
      product_id: productId,
      capacity,
    }, `Posição ${selected.selection_code} guardada.`);
  }

  const availableToRefill = selected?.product_id ? selected.warehouse_quantity ?? products.find((item) => item.id === selected.product_id)?.warehouse_quantity ?? 0 : 0;
  const assignmentPreview = products.find((item) => item.id === productId) ?? null;
  const maxToRefill = selected ? Math.max(0, Math.min(availableToRefill, selected.capacity - selected.quantity)) : 0;
  const machineBackground = machineCode === "M3"
    ? "border-neutral-800 bg-neutral-950"
    : machineCode === "M2"
      ? "border-[#743b40] bg-[#9b5b52]"
      : "border-violet-200 bg-violet-100";

  const machineName = machineCode === "M1" ? "Máquina Café" : machineCode === "M3" ? "Máquina Preta" : "Máquina Castanha";

  const view = <section ref={surfaceRef} className={fullscreen ? "h-full overflow-y-auto overscroll-contain bg-slate-50 text-slate-900" : "space-y-4"}>
    {fullscreen && <header className="sticky top-0 z-10 flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2">
      <h3 className="text-base font-semibold sm:text-lg">{machineName}</h3>
      <div className="flex flex-wrap gap-2">
        {mode === "replenishment" && selected && <button type="button" onClick={() => surfaceRef.current?.scrollTo({ top: 0 })} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-100 lg:hidden">Prateleiras</button>}
        <button ref={closeButtonRef} type="button" onClick={exitFullscreen} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-100"><Minimize size={16} aria-hidden="true" /> Sair do ecrã inteiro</button>
      </div>
    </header>}
    <div className={fullscreen ? "mx-auto grid max-w-7xl grid-cols-1 items-start gap-4 p-2 sm:p-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)]" : "grid grid-cols-1 items-start gap-4"}>
      <div className={`mx-auto w-full min-w-0 space-y-3 rounded-2xl border ${fullscreen ? "p-2 sm:p-4" : "max-w-[660px] p-3 sm:p-5"} ${machineBackground}`}>
        {!fullscreen && <button ref={openButtonRef} type="button" onClick={enterFullscreen} aria-label={`Abrir ${machineName} em ecrã inteiro`} className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-800 px-3 py-3 text-center text-lg font-semibold uppercase tracking-wide text-white hover:bg-slate-700 sm:text-xl">{machineName}<Maximize size={17} aria-hidden="true" className="shrink-0" /></button>}
        {mode === "sale" && <div className="space-y-2 rounded-xl bg-white p-3">
          <label className="block text-sm font-medium text-slate-800">Data da venda<input type="date" value={saleDay} disabled={salePending} onChange={(event) => setSaleDay(event.target.value)} className="field" /></label>
          <p className="text-xs text-slate-600">Cada toque vende uma unidade da posição, sem repor.</p>
          <div className="h-20 overflow-y-auto"><p role={saleFeedback?.state === "error" ? "alert" : "status"} className={`rounded-lg p-2 text-sm ${saleFeedback?.state === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{saleFeedback?.message ?? "Pronto para registar vendas."}</p></div>
        </div>}
        {mode === "replenishment" && <div className="space-y-2 rounded-xl bg-white p-3">
          <p className="text-xs text-slate-600">Cada toque repõe uma unidade a partir do armazém. Use Editar para ajustar o stock ou a posição.</p>
          <div className="h-20 overflow-y-auto"><p role={restockFeedback?.state === "error" ? "alert" : "status"} className={`rounded-lg p-2 text-sm ${restockFeedback?.state === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{restockFeedback?.message ?? "Pronto para repor produtos."}</p></div>
        </div>}
        {shelfRows.map((row, rowIndex) => <div key={rowIndex} className="rounded-xl border-2 border-slate-300 bg-white p-2">
          <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Prateleira {rowIndex + 1}</p>
          <div className="grid gap-1 overflow-x-auto p-0.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(44px, 1fr))` }}>
        {row.map((slot, slotIndex) => {
          const code = shelfCodes[rowIndex][slotIndex];
          const configuredSlot = Boolean(slot && slot.active && (mode === "sale" ? slot.product?.active && slot.product_id : slot.product_id));
          const stocked = Boolean(configuredSlot && slot && slot.quantity > 0);
          const needsRefill = Boolean(configuredSlot && slot && slot.quantity < slot.capacity);
          const isSelected = slot?.id === selectedId;
          const lastFeedback = mode === "sale" ? saleFeedback : restockFeedback;
          const feedback = lastFeedback?.slotId === slot?.id ? lastFeedback : null;
          const price = slot?.product ? slotSalePrice(slot) : null;
          const priceLabel = price == null ? null : euro.format(price);
          return <div key={slot?.id ?? `${rowIndex}-${code}`} className="flex min-w-0 flex-col gap-1"><button
            type="button"
            onClick={() => tapSlot(slot)}
            disabled={!slot || salePending || restockPending || pending || (mode === "sale" && (!slot.active || !slot.product?.active || !slot.product_id))}
            aria-label={`Posição ${code}${slot?.product ? `, ${slot.product.name}, ${slot.quantity} unidades${priceLabel ? `, preço de venda ${priceLabel}` : ""}` : ", sem produto associado"}`}
            title={`${code}${slot?.product ? ` · ${slot.product.name} · ${slot.quantity} un.${priceLabel ? ` · ${priceLabel}` : ""}` : " · por configurar"}`}
            className={`flex w-full flex-1 min-h-[96px] flex-col items-center justify-between rounded-lg border p-1 text-center transition focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:min-h-[112px] disabled:cursor-not-allowed disabled:opacity-60 ${mode === "replenishment" && isSelected ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-600" : needsRefill ? "border-orange-300 bg-orange-50" : stocked ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}
          >{slot?.product?.image_url ? <img src={slot.product.image_url} alt="" className="h-[68px] w-full min-w-0 flex-1 object-contain sm:h-[80px]" /> : <span className="flex h-12 w-12 max-w-full items-center justify-center rounded-md bg-slate-200 text-lg text-slate-500">{slot?.product ? <span className="line-clamp-3 text-[9px] leading-tight">{slot.product.name}</span> : "＋"}</span>}{slot?.product && <span title={needsRefill ? `Faltam ${slot.capacity - slot.quantity} unidades para completar` : "Posição completa"} className={`whitespace-nowrap rounded px-1 text-[10px] font-bold tabular-nums ${needsRefill ? "bg-orange-100 text-orange-800" : "text-slate-600"}`}>{slot.quantity}/{slot.capacity}</span>}<span className="text-xs font-bold text-slate-800">{code}</span>{priceLabel && <span className="block w-full whitespace-nowrap rounded bg-slate-800 px-0.5 py-0.5 text-center text-[11px] leading-4 font-bold text-white tabular-nums sm:text-xs">{priceLabel}</span>}{mode === "sale" ? <span className="flex h-7 shrink-0 items-center text-[9px] leading-3 font-semibold text-emerald-800">{feedback?.state === "saving" ? "A registar…" : feedback?.state === "success" ? "Venda registada ✓" : feedback?.state === "error" ? "Ver aviso" : slot?.product?.active ? "Toque para vender" : "Sem produto"}</span> : <span className="flex h-7 shrink-0 items-center text-[9px] leading-3 font-semibold text-emerald-800">{feedback?.state === "saving" ? "A repor…" : feedback?.state === "success" ? "Reposto ✓" : feedback?.state === "error" ? "Ver aviso" : slot?.product?.active ? "Toque para repor" : "Configurar"}</span>}</button>{mode === "replenishment" && slot?.product_id && <button type="button" aria-label={`Editar posição ${code}`} disabled={pending || salePending || restockPending} onClick={() => editSlot(slot)} className="min-h-7 rounded border border-slate-300 bg-white px-0.5 text-[9px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">Editar</button>}</div>;
        })}
          </div>
        </div>)}
        <div className="rounded-lg bg-slate-800 px-4 py-3 text-center text-xs font-semibold text-white">RECOLHA DO PRODUTO</div>
      </div>
      <div className="min-w-0 space-y-4">
      {extraSlots.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Há posições antigas fora desta numeração ({extraSlots.map((slot) => slot.selection_code).join(", ")}). Foram mantidas para não perder stock ou histórico.</p>}
      <div className={fullscreen ? "grid grid-cols-2 gap-3" : "grid gap-3 sm:grid-cols-3"}>
        <article className="rounded-xl border border-[var(--line)] bg-white p-4"><p className="text-xs text-[var(--muted)]">Posições configuradas</p><p className="mt-1 text-xl font-semibold">{configured} <span className="text-sm font-normal text-[var(--muted)]">/ {positionCount}</span></p></article>
        <article className="rounded-xl border border-[var(--line)] bg-white p-4"><p className="text-xs text-[var(--muted)]">Unidades na máquina</p><p className="mt-1 text-xl font-semibold">{totalQuantity}</p></article>
        <article className={`${fullscreen ? "col-span-2" : ""} rounded-xl border border-[var(--line)] bg-white p-4`}><p className="text-xs text-[var(--muted)]">Como usar</p><p className="mt-1 text-sm">{mode === "sale" ? "Cada toque regista uma venda e reduz o stock da posição." : "Cada toque repõe uma unidade. Use Editar para outras alterações."}</p></article>
      </div>

      {mode === "replenishment" && <aside ref={detailsRef} className="scroll-mt-24 space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        {!selected ? <div><h3 className="font-semibold">Escolha uma posição</h3><p className="mt-2 text-sm text-[var(--muted)]">Use Editar numa posição para ver o produto e atualizar o stock, ou toque numa posição livre para a configurar.</p><div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-900">Verde: posição completa</span><span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">Laranja: falta repor</span><span className="rounded-full bg-slate-200 px-2.5 py-1 text-slate-800">Cinzento: sem produto</span></div>{!slotsWithProducts.length && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">As posições ainda não foram criadas. Aplique a migration de posições da máquina.</p>}</div> : <>
          <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand)]">Posição {selected.selection_code}</p><h3 className="mt-1 flex items-center gap-2 text-lg font-semibold"><ProductThumbnail imageUrl={selected.product?.image_url} name={selected.product?.name ?? "Produto"} size="sm" />{selected.product?.name ?? "Sem produto associado"}</h3></div><button type="button" onClick={() => setSelectedId(null)} aria-label="Fechar posição" className="rounded-lg border border-[var(--line)] px-3 py-1 text-sm">Fechar</button></div>
          {isAdmin && mode === "replenishment" && assignmentPreview && <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3"><ProductThumbnail imageUrl={assignmentPreview.image_url} name={assignmentPreview.name} size="sm" /><span className="text-sm font-medium">{assignmentPreview.name}</span></div>}

          {selected.product_id && selected.product ? <>
            {isAdmin && <DirectStockEditor key={selected.id} productId={selected.product_id} stock={stockUnavailable ? null : {
              warehouseQuantity: availableToRefill,
              positions: [{ id: selected.id, machineName, selectionCode: selected.selection_code, quantity: selected.quantity, capacity: selected.capacity }],
            }} />}
            {isAdmin && mode === "replenishment" && <label className="block text-sm font-medium">Número da posição<input value={slotCode} onChange={(event) => setSlotCode(event.target.value)} maxLength={12} className="field" /></label>}
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4"><div><p className="text-xs text-[var(--muted)]">Na posição</p><p className="mt-1 text-2xl font-semibold">{selected.quantity}<span className="ml-1 text-sm font-normal">un.</span></p></div><div><p className="text-xs text-[var(--muted)]">Capacidade</p><p className="mt-1 text-2xl font-semibold">{selected.capacity}<span className="ml-1 text-sm font-normal">un.</span></p></div></div>
              <p className="text-sm text-[var(--muted)]">Stock no armazém: <strong className="text-[var(--foreground)]">{availableToRefill} un.</strong></p>
              <label className="block text-sm font-medium">Quantidade a repor<input type="number" min="1" max={maxToRefill || undefined} step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} disabled={!maxToRefill} className="field" /></label>
              <button type="button" disabled={pending || restockPending || salePending || maxToRefill < 1} onClick={refill} className="w-full rounded-xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? "A repor…" : "Repor esta posição"}</button>
              {maxToRefill < 1 && <p className="text-sm text-amber-800">Não há stock no armazém ou espaço livre nesta posição.</p>}
            {isAdmin && mode === "replenishment" && selected.quantity === 0 && <details className="rounded-xl border border-[var(--line)] p-3"><summary className="cursor-pointer text-sm font-medium">Alterar produto ou capacidade</summary><div className="mt-3 space-y-3"><label className="block text-sm font-medium">Produto<select value={productId} onChange={(event) => setProductId(event.target.value)} className="field"><option value="">Sem produto</option>{products.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="block text-sm font-medium">Capacidade<input type="number" min="1" step="1" value={capacity} onChange={(event) => setCapacity(event.target.value)} className="field" /></label><button type="button" disabled={pending || !productId} onClick={saveAssignment} className="w-full rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Guardar posição</button></div></details>}
          </> : isAdmin && mode === "replenishment" ? <>
            <label className="block text-sm font-medium">Número da posição<input value={slotCode} onChange={(event) => setSlotCode(event.target.value)} maxLength={12} className="field" /></label>
            <p className="text-sm text-[var(--muted)]">Associe um produto a esta posição. Depois poderá repor stock a partir do armazém.</p>
            <label className="block text-sm font-medium">Produto<select value={productId} onChange={(event) => setProductId(event.target.value)} className="field"><option value="">Escolher produto</option>{products.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="block text-sm font-medium">Capacidade<input type="number" min="1" step="1" value={capacity} onChange={(event) => setCapacity(event.target.value)} className="field" /></label>
            <button type="button" disabled={pending || !productId} onClick={saveAssignment} className="w-full rounded-xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Guardar produto nesta posição</button>
            {!products.length && <p className="text-sm text-amber-800">Crie primeiro um produto no catálogo.</p>}
          </> : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Esta posição ainda está por configurar. Peça a um administrador para associar um produto.</p>}
        </>}

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && !pending && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      </aside>}

      </div>
    </div>
  </section>;

  if (fullscreen !== "dialog") return view;

  return <dialog ref={dialogRef} aria-label={machineName} onClose={() => setFullscreen(null)} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden p-0">{view}</dialog>;
}
