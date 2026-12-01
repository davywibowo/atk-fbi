import Link from "next/link";
import { PageHeader, btnPrimary, btnSecondary } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getPickerProducts } from "@/lib/products";
import { createClient } from "@/lib/supabase/server";
import { WithdrawalForm } from "./withdrawal-form";

export const metadata = { title: "Catat Pengambilan — ATK Management System" };

export default async function CreateWithdrawalPage() {
  await requireRole(["super_admin", "admin_atk"]);
  const supabase = await createClient();

  const [products, { data: departments }] = await Promise.all([
    getPickerProducts(),
    supabase.from("departments").select("id, name").eq("is_active", true).order("name"),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Catat Pengambilan ATK"
        description="Catat barang yang diambil karyawan. Harga dan stok dihitung otomatis."
        action={<Link href="/withdrawals" className={btnSecondary}>Daftar Pengambilan</Link>}
      />

      {products.length === 0 || (departments ?? []).length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-500">
            Pastikan sudah ada minimal satu produk aktif dan satu departemen aktif sebelum mencatat pengambilan.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/products/create" className={btnPrimary}>Tambah Produk</Link>
            <Link href="/departments" className={btnSecondary}>Kelola Departemen</Link>
          </div>
        </div>
      ) : (
        <WithdrawalForm products={products} departments={departments ?? []} />
      )}
    </div>
  );
}
