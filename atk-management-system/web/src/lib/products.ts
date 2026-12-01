import "server-only";
import type { PickerProduct } from "@/lib/picker-types";
import { createClient } from "@/lib/supabase/server";

type RawUnit = { id: string; unit_name: string; conversion_qty: number; price: number | string; is_base: boolean; is_active: boolean };

// Produk aktif beserta satuan, untuk dropdown pada form stok & pengambilan.
export async function getPickerProducts(): Promise<PickerProduct[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("id, sku, name, current_stock, product_units(id, unit_name, conversion_qty, price, is_base, is_active)")
    .eq("status", "active")
    .order("name")
    .limit(1000);

  return (data ?? []).map((p) => {
    const units = ((p.product_units ?? []) as RawUnit[])
      .filter((u) => u.is_active)
      .sort((a, b) => Number(b.is_base) - Number(a.is_base) || a.conversion_qty - b.conversion_qty);
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      current_stock: p.current_stock,
      base_unit: units.find((u) => u.is_base)?.unit_name ?? "",
      units: units.map((u) => ({
        id: u.id,
        unit_name: u.unit_name,
        conversion_qty: u.conversion_qty,
        price: Number(u.price),
      })),
    };
  });
}
