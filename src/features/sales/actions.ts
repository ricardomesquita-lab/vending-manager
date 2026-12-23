"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/postgres/server";

export async function registerSale(formData: FormData): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || !["administrator", "operator"].includes(profile.role)) return "Não tem permissão para registar vendas.";
  let lines: unknown;
  try { lines = JSON.parse(String(formData.get("lines_json") ?? "")); }
  catch { return "A lista de produtos da venda é inválida."; }
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 100) return "Adicione entre um e cem produtos à venda.";
  const { error } = await store.rpc("register_sale", {
    p_machine_id: String(formData.get("machine_id") ?? ""),
    p_sale_date: String(formData.get("sale_date") ?? ""),
    p_lines: lines,
    p_request_key: String(formData.get("request_key") ?? ""),
  });
  if (error) return error.code === "23514" ? "O stock disponível na máquina é insuficiente." : "A venda não foi registada. Confirme os dados e se o caixa desse dia já foi fechado.";
  revalidatePath("/sales");
  revalidatePath("/replenishments");
  revalidatePath("/stock");
  revalidatePath("/cash");
  return null;
}

export async function voidSale(saleId: string, reason: string): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return "Só um administrador pode anular vendas.";
  const { error } = await store.rpc("void_sale", { p_sale_id: saleId, p_reason: reason.trim() });
  if (error) return "A venda não foi anulada. Confirme se ainda está ativa e indique uma justificação.";
  revalidatePath("/sales");
  revalidatePath("/replenishments");
  revalidatePath("/stock");
  revalidatePath("/cash");
  return null;
}

export async function undoMachineSaleClick(saleId: string): Promise<string | null> {
  if (typeof saleId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(saleId)) return "Venda inválida.";
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return "Só um administrador pode anular vendas.";
  const { error } = await store.voidRecentMachineClick(saleId);
  if (error) return error.code === "23514" ? "A anulação ultrapassaria a capacidade da posição. Confirme o stock físico antes de tentar novamente." : "Não foi possível anular este clique. Atualize o histórico e confirme se já foi anulado.";
  for (const path of ["/replenishments", "/stock", "/products", "/reports", "/dashboard", "/sales", "/cash"]) revalidatePath(path);
  return null;
}
