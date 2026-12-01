import Link from "next/link";
import { PageHeader, btnPrimary } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getPickerProducts } from "@/lib/products";
import { UUID_RE } from "@/lib/query";
import { IncomingForm } from "./incoming-form";

export const metadata = { title: "Stok Masuk — ATK Management System" };

export default async function IncomingPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  await requireRole(["super_admin", "admin_atk"]);
  const { product } = await searchParams;
  const products = await getPickerProducts();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Stok Masuk"
        description="Catat pembelian atau barang masuk. Stok dihitung otomatis dalam satuan dasar."
      />
      {products.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-500">Belum ada produk aktif. Tambahkan produk terlebih dahulu.</p>
          <Link href="/products/create" className={`${btnPrimary} mt-4`}>Tambah Produk</Link>
        </div>
      ) : (
        <IncomingForm products={products} initialProductId={UUID_RE.test(product ?? "") ? product : undefined} />
      )}
    </div>
  );
}
