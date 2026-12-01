import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getPickerProducts } from "@/lib/products";
import { UUID_RE } from "@/lib/query";
import { AdjustForm } from "./adjust-form";

export const metadata = { title: "Penyesuaian Stok — ATK Management System" };

export default async function AdjustPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  await requireRole(["super_admin"]);
  const { product } = await searchParams;
  const products = await getPickerProducts();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Penyesuaian Stok"
        description="Koreksi stok, barang rusak/hilang, atau hasil opname fisik. Setiap penyesuaian tercatat permanen."
      />
      <AdjustForm products={products} initialProductId={UUID_RE.test(product ?? "") ? product : undefined} />
    </div>
  );
}
