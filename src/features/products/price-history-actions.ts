"use server";

import { createClient } from "@/lib/postgres/server";

export type ProductPriceEntry = {
  id: string;
  priceGross: number;
  changedAt: string;
  scope: string;
};

type PriceHistoryResult = { entries: ProductPriceEntry[] } | { error: string };
type DatabasePrice = {
  id: string;
  sale_price_gross: number | string;
  changed_at: string;
  machine_id: string | null;
  machines: { name: string }[];
};

export async function getProductPriceHistory(productId: string): Promise<PriceHistoryResult> {
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (typeof productId !== "string" || !uuid.test(productId)) return { error: "Produto inválido." };
  const store = await createClient();
  if (!store) return { error: "Inicia sessão para consultar o histórico." };
  const { data: { user } } = await store.auth.getUser();
  if (!user) return { error: "Inicia sessão para consultar o histórico." };
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return { error: "Não tens acesso ao histórico de preços da ficha." };

  const { data, error } = await store.from("product_price_history")
    .select("id,sale_price_gross,changed_at,machine_id,machines(name)")
    .eq("product_id", productId)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) return { error: "Não foi possível carregar o histórico de preços." };
  return {
    entries: ((data ?? []) as DatabasePrice[]).map((row) => ({
      id: row.id,
      priceGross: Number(row.sale_price_gross),
      changedAt: row.changed_at,
      scope: row.machine_id ? row.machines[0]?.name ?? "Máquina" : "Preço base",
    })),
  };
}
