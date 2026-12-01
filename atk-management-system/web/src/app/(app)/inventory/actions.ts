"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { adjustSchema, stockInSchema } from "@/lib/schemas/inventory";
import { createClient } from "@/lib/supabase/server";

export type StockResult = { error?: string; stockBefore?: number; stockAfter?: number };

type RpcResult = { stock_before: number; stock_after: number };

function refresh() {
  revalidatePath("/inventory");
  revalidatePath("/inventory/movements");
  revalidatePath("/products");
  revalidatePath("/dashboard");
}

// Otorisasi ganda: peran dicek di sini, lalu dicek lagi di dalam fungsi database.
export async function recordStockInAction(input: unknown): Promise<StockResult> {
  await requireRole(["super_admin", "admin_atk"]);

  const parsed = stockInSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_record_stock_in", {
    p_product_id: v.product_id,
    p_unit_id: v.unit_id,
    p_quantity: Number(v.quantity),
    p_reason: v.reason,
    p_supplier: v.supplier || null,
    p_unit_cost: v.unit_cost === "" ? null : Number(v.unit_cost),
    p_notes: v.notes || null,
  });
  if (error) return { error: friendlyError(error) };

  refresh();
  const r = data as RpcResult;
  return { stockBefore: r.stock_before, stockAfter: r.stock_after };
}

export async function adjustStockAction(input: unknown): Promise<StockResult> {
  await requireRole(["super_admin"]);

  const parsed = adjustSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_adjust_stock", {
    p_product_id: v.product_id,
    p_reason: v.reason,
    p_notes: v.notes,
    p_delta: v.mode === "delta" ? Number(v.value) : null,
    p_target_stock: v.mode === "target" ? Number(v.value) : null,
  });
  if (error) return { error: friendlyError(error) };

  refresh();
  const r = data as RpcResult;
  return { stockBefore: r.stock_before, stockAfter: r.stock_after };
}
