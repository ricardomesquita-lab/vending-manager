"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/postgres/server";

function readPurchaseCost(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return null;
  const amount = value.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d{1,4})?|\.\d{1,4})$/.test(amount)) return null;
  const cost = Number(amount);
  return Number.isFinite(cost) && cost <= 99999999.9999 ? cost : null;
}

async function prepareProductImage(formData: FormData) {
  const file = formData.get("product_image");
  if (!(file instanceof File) || file.size === 0) return {};
  const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  if (!extensions[file.type]) return { error: "A foto deve estar em formato JPG, PNG ou WebP." };
  if (file.size > 5 * 1024 * 1024) return { error: "A foto não pode exceder 5 MB." };
  const id = randomUUID();
  const contents = Buffer.from(await file.arrayBuffer()).toString('base64');
  return { url: `/product-images/${id}`, image: { id, mimeType: file.type, contents } };
}

export async function createProduct(formData: FormData): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return "Só um administrador pode criar produtos.";
  const name = String(formData.get("name") ?? "").trim();
  const categoryId = String(formData.get("category_id") ?? "");
  const salePrice = Number(formData.get("sale_price_gross"));
  const vatRate = Number(formData.get("vat_rate"));
  const averageCost = readPurchaseCost(formData.get("average_cost_ex_vat") ?? "0");
  if (averageCost === null) return "Indique um preço de compra válido, com até quatro casas decimais.";
  const warehouseMinimum = Number(formData.get("warehouse_minimum") ?? 0);
  if (!name || !categoryId || !Number.isFinite(salePrice) || salePrice < 0 || !Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100 || !Number.isInteger(warehouseMinimum) || warehouseMinimum < 0) {
    return "Verifique o nome, categoria, preços, IVA e stocks mínimos.";
  }

  const uploadedImage = await prepareProductImage(formData);
  if (uploadedImage.error) return uploadedImage.error;
  const { error } = await store.from("products").insert({
    internal_code: `AUTO-${randomUUID()}`,
    active: formData.get("active_present") !== "on" || formData.get("active") === "on",
    name,
    image_url: uploadedImage.url ?? null,
    category_id: categoryId,
    description: String(formData.get("description") ?? "").trim(),
    preferred_supplier_id: String(formData.get("preferred_supplier_id") ?? "") || null,
    average_cost_ex_vat: averageCost,
    has_volta: formData.get("has_volta") === "on",
    vat_rate: vatRate,
    sale_price_gross: salePrice,
    warehouse_minimum: warehouseMinimum,
  }).withImage(uploadedImage.image);
  if (error) return error.code === "23505" ? "Já existe um produto com esse código." : `Não foi possível guardar o produto. Detalhe: ${error.message}`;
  revalidatePath("/products");
  revalidatePath("/stock");
  revalidatePath("/sales");
  revalidatePath("/replenishments");
  return null;
}

export async function updateProduct(productId: string, formData: FormData): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return "Só um administrador pode editar produtos.";
  const name = String(formData.get("name") ?? "").trim();
  const categoryId = String(formData.get("category_id") ?? "");
  const salePrice = Number(formData.get("sale_price_gross"));
  const vatRate = Number(formData.get("vat_rate"));
  const warehouseMinimum = Number(formData.get("warehouse_minimum"));
  const costProvided = formData.has("average_cost_ex_vat");
  const averageCost = readPurchaseCost(formData.get("average_cost_ex_vat"));
  if (costProvided && averageCost === null) return "Indique um preço de compra válido, com até quatro casas decimais.";
  if (!name || !categoryId || !Number.isFinite(salePrice) || salePrice < 0 || !Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100 || !Number.isInteger(warehouseMinimum) || warehouseMinimum < 0) {
    return "Verifique o nome, categoria, preço, IVA e stocks mínimos.";
  }
  const uploadedImage = await prepareProductImage(formData);
  if (uploadedImage.error) return uploadedImage.error;
  const { error } = await store.from("products").update({
    name,
    ...(uploadedImage.url ? { image_url: uploadedImage.url } : {}),
    category_id: categoryId,
    description: String(formData.get("description") ?? "").trim(),
    preferred_supplier_id: String(formData.get("preferred_supplier_id") ?? "") || null,
    vat_rate: vatRate,
    sale_price_gross: salePrice,
    warehouse_minimum: warehouseMinimum,
    ...(averageCost === null ? {} : { average_cost_ex_vat: averageCost }),
    ...(formData.has("has_volta") ? { has_volta: formData.get("has_volta") === "on" } : {}),
    active: formData.get("active") === "on",
  }).eq("id", productId).isNull("removed_at").withImage(uploadedImage.image);
  if (error) return error.code === "23505" ? "Já existe outro produto com esse código." : `Não foi possível atualizar o produto. Detalhe: ${error.message}`;
  revalidatePath("/products");
  revalidatePath("/purchases");
  revalidatePath("/stock");
  revalidatePath("/sales");
  revalidatePath("/replenishments");
  return null;
}

export async function setProductRemoved(productId: string, remove: boolean): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return "Só um administrador pode eliminar ou restaurar produtos.";
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(productId) || typeof remove !== "boolean") {
    return "Produto inválido.";
  }

  const { data, error } = await store.rpc("set_product_removed", { p_product_id: productId, p_remove: remove });
  if (error) return remove ? "Não foi possível eliminar o produto." : "Não foi possível restaurar o produto.";
  if (data === "stock") return "Ainda há stock deste produto. Retire o stock do armazém e das máquinas antes de o eliminar.";
  if (data === "slot") return "Retire este produto das posições das máquinas antes de o eliminar.";
  if (data !== "ok") return "Não foi possível encontrar o produto.";
  for (const path of ["/products", "/dashboard", "/stock", "/replenishments", "/sales", "/reports"]) revalidatePath(path);
  return null;
}

export async function setMachinePrice(formData: FormData): Promise<string | null> {
  const store = await createClient();
  if (!store) return "Inicie sessão para continuar.";
  const { data: { user } } = await store.auth.getUser();
  if (!user) return "Inicie sessão para continuar.";
  const { data: profile } = await store.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "administrator") return "Só um administrador pode alterar preços.";
  const machineId = String(formData.get("machine_id") ?? "");
  const productId = String(formData.get("product_id") ?? "");
  const price = Number(formData.get("sale_price_gross"));
  if (!machineId || !productId || !Number.isFinite(price) || price < 0) return "Escolha uma máquina, um produto e um preço válido.";
  const { error } = await store.from("machine_product_prices").upsert({ machine_id: machineId, product_id: productId, sale_price_gross: price }, { onConflict: "machine_id,product_id" });
  if (error) return "Não foi possível guardar o preço por máquina.";
  revalidatePath("/products");
  return null;
}
