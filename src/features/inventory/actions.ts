"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/postgres/server";

export async function registerInventoryCount(formData: FormData): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || !["administrator", "operator"].includes(profile.role)) return "Não tem permissão para registar inventários.";
  const scope = String(formData.get("scope") ?? "");
  if (scope !== "warehouse" && scope !== "machine") return "Escolha o local do inventário.";
  let lines: unknown;
  try { lines = JSON.parse(String(formData.get("lines_json") ?? "")); }
  catch { return "A lista de contagens é inválida."; }
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 100) return "Adicione entre um e cem produtos ao inventário.";
  const machineId = scope === "machine" ? String(formData.get("machine_id") ?? "") : null;
  const justification = String(formData.get("justification") ?? "").trim();
  const { error } = profile.role === "administrator"
    ? await store.confirmInventoryCount({ scope, machineId, justification, lines })
    : await store.rpc("record_inventory_count", {
      p_scope: scope,
      p_machine_id: machineId,
      p_justification: justification,
      p_lines: lines,
    });
  if (error) return "O inventário não foi confirmado. Confirme o local, contagens e justificação.";
  revalidatePath("/inventory");
  revalidatePath("/stock");
  revalidatePath("/replenishments");
  revalidatePath("/sales");
  revalidatePath("/dashboard");
  return null;
}

export async function approveInventoryCount(countId: string): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return "Só um administrador pode autorizar correções de stock.";
  const { error } = await store.rpc("approve_inventory_count", { p_count_id: countId });
  if (error) return "A correção não foi aplicada. O stock pode ter mudado desde a contagem; confirme os movimentos mais recentes.";
  revalidatePath("/inventory");
  revalidatePath("/stock");
  revalidatePath("/replenishments");
  return null;
}

export async function correctDirectStock(formData: FormData): Promise<string | null> {
  const productId = String(formData.get("product_id") ?? "");
  const slotId = String(formData.get("slot_id") ?? "");
  const expected = String(formData.get("quantity_before") ?? "");
  const quantity = String(formData.get("quantity_counted") ?? "");
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const validQuantity = (value: string) => /^\d{1,10}$/.test(value) && Number(value) <= 2147483647;
  if (!uuid.test(productId) || (slotId && !uuid.test(slotId)) || !validQuantity(expected) || !validQuantity(quantity)) {
    return "Indica uma quantidade inteira, igual ou superior a zero.";
  }
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { error } = await store.rpc("correct_direct_stock", {
    p_product_id: productId,
    p_slot_id: slotId || null,
    p_expected: Number(expected),
    p_quantity: Number(quantity),
  });
  if (error?.code === "42501") return "Só um administrador pode corrigir o stock.";
  if (error?.code === "40001" || error?.code === "40P01") return "O stock ou a posição mudou entretanto. Atualiza a ficha e confirma a contagem.";
  if (error?.code === "23514") return "A quantidade ultrapassa a capacidade da posição ou da máquina.";
  if (error?.code === "P0002") return "O stock da máquina não coincide com o total das posições. Confirma os saldos em Stocks antes de corrigir esta posição.";
  if (error) return "Não foi possível guardar a correção de stock.";
  for (const path of ["/products", "/inventory", "/stock", "/replenishments", "/sales", "/dashboard"]) {
    revalidatePath(path);
  }
  return null;
}
