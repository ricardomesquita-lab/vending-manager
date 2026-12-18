import Link from "next/link";
import { redirect } from "next/navigation";
import { PhaseTwoNav } from "@/components/phase-two-nav";
import { dailyCash } from "@/features/cash/daily-cash.mjs";
import { createClient } from "@/lib/postgres/server";

export const dynamic = "force-dynamic";
const euro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const dates = new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeZone: "Europe/Lisbon" });

type Filters = { machine?: string; from?: string; to?: string };
type CashRecord = { operation_date: string; operation_type: string; amount: string | number };
const validDate = (d?: string) => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return "";
  const time = Date.parse(d);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === d ? d : "";
};

export default async function SalesPage({searchParams}: {searchParams: Promise<Filters>}) {
  const store = await createClient();
  if (!store) redirect("/login");
  const { data: { user } } = await store.auth.getUser();
  if (!user) redirect("/login");

  const filters = await searchParams;
  const from = validDate(filters.from);
  const to = validDate(filters.to);
  const { data: machines, error: machineError } = await store.from("machines").select("id,name").order("name");
  const machine = machines?.some(m=>m.id===filters.machine) ? filters.machine : undefined;
  const query = store.from("cash_operations").select("operation_date,operation_type,amount").order("operation_date",{ascending:false});
  if (machine) query.eq("machine_id",machine);
  if (from) query.gte("operation_date",from);
  if (to) query.lte("operation_date",to);
  const { data, error } = await query;
  const rows = dailyCash((data ?? []) as CashRecord[]);

  return <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
    <header className="mb-6">
      <p className="text-sm font-semibold tracking-wide text-[var(--brand)]">VENDING MANAGER</p>
      <h1 className="mt-1 text-2xl font-semibold">Vendas</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Dinheiro físico retirado e trocos repostos, por dia. Não é um registo de vendas individuais.</p>
    </header>
    <PhaseTwoNav />
    <div className="mt-6"><Link href="/replenishments#movimentos-dinheiro" className="font-semibold text-[var(--brand)]">Registar movimento de caixa</Link></div>
    <form className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--line)] bg-white p-4">
      <label className="text-sm">Máquina<select name="machine" defaultValue={machine ?? ""} className="field"><option value="">Todas</option>{(machines ?? []).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label className="text-sm">De<input type="date" name="from" defaultValue={from} className="field" /></label>
      <label className="text-sm">Até<input type="date" name="to" defaultValue={to} className="field" /></label>
      <button className="rounded-xl bg-[var(--brand)] px-5 py-3 text-sm font-semibold text-white">Filtrar</button>
    </form>
    {error || machineError ? <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar os movimentos de caixa.</p> :
      <div className="mt-5 overflow-x-auto rounded-2xl border border-[var(--line)] bg-white">
        <table className="w-full text-sm tabular-nums" aria-label="Movimentos diários de caixa">
          <thead className="border-b bg-slate-50"><tr><th scope="col" className="px-3 py-3 text-left">Dia</th><th scope="col" className="px-3 py-3 text-right">Valor retirado</th><th scope="col" className="px-3 py-3 text-right">Valor reposto</th></tr></thead>
          <tbody>{rows.map(row=><tr key={row.day} className="border-b last:border-0"><th scope="row" className="px-3 py-3 text-left">{dates.format(new Date(row.day+"T12:00:00Z"))}</th><td className="px-3 py-3 text-right">{euro.format(row.withdrawn/100)}</td><td className="px-3 py-3 text-right">{euro.format(row.replenished/100)}</td></tr>)}
            {!rows.length && <tr><td colSpan={3} className="px-3 py-8 text-center text-[var(--muted)]">Sem movimentos no período selecionado.</td></tr>}
          </tbody>
        </table>
      </div>}
  </main>;
}
