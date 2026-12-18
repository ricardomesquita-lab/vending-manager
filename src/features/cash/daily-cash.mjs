// Aggregate recorded cash, not product sales. Use cents when adding money.
export function dailyCash(operations) {
  const days = new Map();
  for (const {operation_date: day, operation_type: type, amount} of operations) {
    if (!["collection", "withdrawal", "float_reinforcement"].includes(type)) continue;
    const date = String(day).slice(0,10);
    const row = days.get(date) ?? {day:date, withdrawn:0, replenished:0};
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(cents)) continue;
    if (type === "float_reinforcement") row.replenished += cents;
    else row.withdrawn += cents;
    days.set(date,row);
  }
  return [...days.values()].sort((a,b)=>b.day.localeCompare(a.day));
}
