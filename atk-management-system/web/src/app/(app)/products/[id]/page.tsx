import { notFound } from "next/navigation";
import { Badge, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { formatNumber } from "@/lib/format";
import { UUID_RE } from "@/lib/query";
import type { ProductFormValues } from "@/lib/schemas/product";
import { createClient } from "@/lib/supabase/server";
import { ProductForm } from "../product-form";

export const metadata = { title: "Detail Produk — ATK Management System" };

type Unit = {
  id: string;
  unit_name: string;
  conversion_qty: number;
  price: number | string;
  is_base: boolean;
  is_active: boolean;
};

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireProfile();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: product }, { data: allCategories }] = await Promise.all([
    supabase.from("products").select("*, product_units(*)").eq("id", id).maybeSingle(),
    supabase.from("categories").select("id, name, is_active").order("name"),
  ]);
  if (!product) notFound();

  const units = ([...(product.product_units ?? [])] as Unit[]).sort(
    (a, b) => Number(b.is_base) - Number(a.is_base) || a.conversion_qty - b.conversion_qty
  );
  const base = units.find((u) => u.is_base);
  const categories = (allCategories ?? []).filter((c) => c.is_active || c.id === product.category_id);

  const defaults: ProductFormValues = {
    sku: product.sku,
    name: product.name,
    category_id: product.category_id ?? "",
    description: product.description ?? "",
    min_stock: String(product.min_stock),
    status: product.status,
    allow_negative_stock: product.allow_negative_stock,
    units: units.map((u) => ({
      unit_id: u.id,
      unit_name: u.unit_name,
      conversion_qty: String(u.conversion_qty),
      price: String(u.price),
      is_base: u.is_base,
      is_active: u.is_active,
    })),
  };

  const canEdit = profile.role === "super_admin" || profile.role === "admin_atk";
  const low = product.status === "active" && product.current_stock <= product.min_stock;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={product.name} description={`SKU ${product.sku}`} />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Stok saat ini</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">
            {formatNumber(product.current_stock)} <span className="text-sm font-normal text-slate-500">{base?.unit_name}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Stok minimum</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">
            {formatNumber(product.min_stock)} <span className="text-sm font-normal text-slate-500">{base?.unit_name}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Kondisi</p>
          <div className="mt-2 flex gap-2">
            <Badge tone={product.status === "active" ? "green" : "slate"}>
              {product.status === "active" ? "Aktif" : "Diarsipkan"}
            </Badge>
            {low && <Badge tone="orange">Stok menipis</Badge>}
          </div>
        </div>
      </div>
      <p className="-mt-3 text-xs text-slate-500">
        Stok tidak dapat diubah di sini. Gunakan Stok Masuk, Pengambilan, atau Penyesuaian agar setiap perubahan tercatat.
      </p>

      <ProductForm
        mode="edit"
        productId={id}
        defaultValues={defaults}
        categories={categories}
        readOnly={!canEdit}
        isSuperAdmin={profile.role === "super_admin"}
      />
    </div>
  );
}
