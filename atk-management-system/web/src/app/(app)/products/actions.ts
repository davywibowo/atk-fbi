"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { UUID_RE } from "@/lib/query";
import { productSchema } from "@/lib/schemas/product";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string; id?: string };

const MANAGE = ["super_admin", "admin_atk"] as const;

// Validasi ulang di server: data dari klien tidak pernah dipercaya.
export async function createProductAction(input: unknown): Promise<Result> {
  await requireRole([...MANAGE]);

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const v = parsed.data;

  const base = v.units.find((u) => u.is_base);
  if (!base) return { error: "Harus ada tepat satu satuan dasar." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_create_product", {
    p_sku: v.sku,
    p_name: v.name,
    p_category_id: v.category_id || null,
    p_description: v.description || null,
    p_base_unit: base.unit_name,
    p_base_price: Number(base.price),
    p_min_stock: Number(v.min_stock),
    p_alt_units: v.units
      .filter((u) => !u.is_base)
      .map((u) => ({
        unit_name: u.unit_name,
        conversion_qty: Number(u.conversion_qty),
        price: Number(u.price),
      })),
  });

  if (error) return { error: friendlyError(error) };

  revalidatePath("/products");
  revalidatePath("/dashboard");
  return { id: data as string };
}

export async function updateProductAction(productId: string, input: unknown): Promise<Result> {
  const profile = await requireRole([...MANAGE]);
  if (!UUID_RE.test(productId)) return { error: "Produk tidak valid." };

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_update_product", {
    p_product_id: productId,
    p_name: v.name,
    p_category_id: v.category_id || null,
    p_description: v.description || null,
    p_min_stock: Number(v.min_stock),
    p_status: v.status,
    // Hanya Super Admin yang boleh mengubah izin stok negatif (NULL = biarkan nilai lama)
    p_allow_negative: profile.role === "super_admin" ? v.allow_negative_stock : null,
    p_units: v.units.map((u) => ({
      id: u.unit_id ?? null,
      unit_name: u.unit_name,
      conversion_qty: Number(u.conversion_qty),
      price: Number(u.price),
      is_active: u.is_active,
    })),
  });

  if (error) return { error: friendlyError(error) };

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath("/dashboard");
  return { id: productId };
}
