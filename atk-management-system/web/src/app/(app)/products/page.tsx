import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { Badge, EmptyState, PageHeader, btnPrimary, btnSecondary, inputClass, linkAction } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { formatIDR, formatNumber } from "@/lib/format";
import { PAGE_SIZE, UUID_RE, parsePage, sanitizeSearch } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Produk ATK — ATK Management System" };

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; status?: string; page?: string }>;
}) {
  const profile = await requireProfile();
  const sp = await searchParams;

  const q = sanitizeSearch(sp.q);
  const page = parsePage(sp.page);
  const category = UUID_RE.test(sp.category ?? "") ? (sp.category as string) : "";
  const status = sp.status === "archived" || sp.status === "all" ? sp.status : "active";
  const canManage = profile.role === "super_admin" || profile.role === "admin_atk";

  const supabase = await createClient();
  let query = supabase
    .from("v_products")
    .select("id, sku, name, category_name, current_stock, min_stock, base_unit, base_price, status, is_low_stock", {
      count: "exact",
    })
    .order("name")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (q) query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%`);
  if (category) query = query.eq("category_id", category);
  if (status !== "all") query = query.eq("status", status);

  const [{ data: products, count }, { data: categories }] = await Promise.all([
    query,
    supabase.from("categories").select("id, name").eq("is_active", true).order("name"),
  ]);

  const params: Record<string, string> = {};
  if (q) params.q = q;
  if (category) params.category = category;
  if (status !== "active") params.status = status;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produk ATK"
        description="Daftar alat tulis kantor beserta stok dan harga."
        action={
          canManage ? (
            <Link href="/products/create" className={btnPrimary}>
              <Plus className="h-4 w-4" /> Tambah Produk
            </Link>
          ) : undefined
        }
      />

      <form method="get" className="grid gap-3 sm:grid-cols-[1fr_12rem_10rem_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input name="q" defaultValue={q} placeholder="Cari nama atau SKU..." className={`${inputClass} pl-9`} />
        </div>
        <select name="category" defaultValue={category} className={inputClass}>
          <option value="">Semua kategori</option>
          {(categories ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select name="status" defaultValue={status} className={inputClass}>
          <option value="active">Aktif</option>
          <option value="archived">Diarsipkan</option>
          <option value="all">Semua status</option>
        </select>
        <button type="submit" className={btnSecondary}>Terapkan</button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {!products || products.length === 0 ? (
          <EmptyState message="Tidak ada produk yang cocok dengan filter." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">SKU</th>
                <th className="px-5 py-3 font-medium">Nama</th>
                <th className="px-5 py-3 font-medium">Kategori</th>
                <th className="px-5 py-3 text-right font-medium">Stok</th>
                <th className="px-5 py-3 text-right font-medium">Harga dasar</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 text-slate-500">{p.sku}</td>
                  <td className="px-5 py-3 font-medium text-slate-900">{p.name}</td>
                  <td className="px-5 py-3 text-slate-700">{p.category_name ?? "-"}</td>
                  <td className="px-5 py-3 text-right">
                    <span className={p.is_low_stock ? "font-medium text-orange-600" : "text-slate-900"}>
                      {formatNumber(p.current_stock)} {p.base_unit}
                    </span>
                    {p.is_low_stock && (
                      <span className="ml-2 align-middle"><Badge tone="orange">Menipis</Badge></span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right text-slate-700">
                    {formatIDR(p.base_price)}<span className="text-xs text-slate-400"> / {p.base_unit}</span>
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={p.status === "active" ? "green" : "slate"}>
                      {p.status === "active" ? "Aktif" : "Diarsipkan"}
                    </Badge>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Link href={`/products/${p.id}`} className={linkAction}>
                      {canManage ? "Kelola" : "Lihat"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} basePath="/products" params={params} />
    </div>
  );
}
