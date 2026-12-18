import Link from "next/link";
import { redirect } from "next/navigation";
import { PhaseTwoNav } from "@/components/phase-two-nav";
import { createClient } from "@/lib/postgres/server";

export const dynamic = "force-dynamic";
const euro = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const dates = new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Lisbon" });

type Filters = { machine?: string; date?: string };
type CashRecord = { id: string; operation_date: string; operation_type: "collection" | "withdrawal" | "float_reinforcement"; amount: string | number };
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
  const date = validDate(filters.date);
  const { data: machines, error: machineError } = await store.from("machines").select("id,name").order("name");
  const machine = machines?.some(m=>m.id===filters.machine) ? filters.machine : undefined;
  const query = store.from("cash_operations").select("id,operation_date,operation_type,amount")
    .order("operation_date", { ascending: false }).order("created_at", { ascending: false }).order("id");
  if (machine) query.eq("machine_id",machine);
  if (date) query.eq("operation_date", date);
  const { data, error } = await query;
  const rows = (data ?? []) as CashRecord[];

  return <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
    <header className="mb-6">
      <h1 className="mt-1 text-2xl font-semibold">Vendas</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Cada linha mostra a data do movimento, o dinheiro retirado ou os trocos repostos.</p>
    </header>
    <PhaseTwoNav />
    <div className="mt-6"><Link href="/replenishments#movimentos-dinheiro" className="font-semibold text-[var(--brand)]">Registar movimento de caixa</Link></div>
    <form className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--line)] bg-white p-4">
      <label className="text-sm">Máquina<select name="machine" defaultValue={machine ?? ""} className="field"><option value="">Todas</option>{(machines ?? []).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label className="text-sm">Data<input type="date" name="date" defaultValue={date} className="field" /></label>
      <button className="rounded-xl bg-[var(--brand)] px-5 py-3 text-sm font-semibold text-white">Filtrar</button>
      {(date || machine) && <Link href="/sales" className="px-2 py-3 text-sm text-[var(--brand)]">Limpar filtros</Link>}
    </form>
    {error || machineError ? <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar os movimentos de caixa.</p> :
      <div className="mt-5 overflow-x-auto rounded-2xl border border-[var(--line)] bg-white">
        <table className="w-full text-sm tabular-nums" aria-label="Movimentos de caixa">
          <thead className="border-b bg-slate-50"><tr><th scope="col" className="px-3 py-3 text-left">Dia</th><th scope="col" className="px-3 py-3 text-right">Valor retirado</th><th scope="col" className="px-3 py-3 text-right">Valor reposto</th></tr></thead>
          <tbody>
            {rows.map(row => {
              const replenishment = row.operation_type === "float_reinforcement";
              const amount = euro.format(Number(row.amount));
              return <tr key={row.id} className="border-b last:border-0">
                <th scope="row" className="px-3 py-3 text-left">
                  <time dateTime={row.operation_date}>{dates.format(new Date(row.operation_date + "T12:00:00Z"))}</time>
                </th>
                <td className="px-3 py-3 text-right">{replenishment ? "—" : amount}</td>
                <td className="px-3 py-3 text-right">{replenishment ? amount : "—"}</td>
              </tr>;
            })}
            {!rows.length && <tr><td colSpan={3} className="px-3 py-8 text-center text-[var(--muted)]">{date ? "Sem movimentos nesta data." : "Sem movimentos de caixa."}</td></tr>}
          </tbody>
        </table>
      </div>}
  </main>;
}
