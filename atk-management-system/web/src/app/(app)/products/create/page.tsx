import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import type { ProductFormValues } from "@/lib/schemas/product";
import { createClient } from "@/lib/supabase/server";
import { ProductForm } from "../product-form";

export const metadata = { title: "Tambah Produk — ATK Management System" };

const defaults: ProductFormValues = {
  sku: "",
  name: "",
  category_id: "",
  description: "",
  min_stock: "0",
  status: "active",
  allow_negative_stock: false,
  units: [{ unit_name: "Pcs", conversion_qty: "1", price: "0", is_base: true, is_active: true }],
};

export default async function CreateProductPage() {
  await requireRole(["super_admin", "admin_atk"]);
  const supabase = await createClient();
  const { data: categories } = await supabase
    .from("categories")
    .select("id, name")
    .eq("is_active", true)
    .order("name");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Tambah Produk"
        description="Stok awal dicatat lewat menu Stok Masuk setelah produk dibuat."
      />
      <ProductForm mode="create" defaultValues={defaults} categories={categories ?? []} />
    </div>
  );
}
