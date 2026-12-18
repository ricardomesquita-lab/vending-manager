"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/postgres/server";

async function verifyCashRole() {
  const store = await createClient();
  if (!store) return { store: null, error: "Inicie sessão para continuar." };
  const { data: { user } } = await store.auth.getUser();
  if (!user) return { store: null, error: "Inicie sessão para continuar." };
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || !["administrator", "operator"].includes(profile.role)) return { store: null, error: "Não tem permissão para gerir caixa." };
  return { store, error: null };
}

export async function recordCashOperation(formData: FormData): Promise<string | null> {
  const { store, error } = await verifyCashRole();
  if (!store) return error;
  const operationType = String(formData.get("operation_type") ?? "");
  if (!["collection", "float_reinforcement", "withdrawal"].includes(operationType)) return "Escolha um tipo de operação válido.";
  const { error: rpcError } = await store.rpc("record_cash_operation", {
    p_machine_id: String(formData.get("machine_id") ?? ""),
    p_operation_date: String(formData.get("operation_date") ?? ""),
    p_operation_type: operationType,
    p_amount: Number(formData.get("amount")),
    p_notes: String(formData.get("notes") ?? "").trim(),
    p_request_key: String(formData.get("request_key") ?? ""),
  });
  if (rpcError) return "A operação não foi registada. Confirme a data, máquina e valor.";
  revalidatePath("/cash");
  revalidatePath("/sales");
  revalidatePath("/replenishments");
  return null;
}

