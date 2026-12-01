import Link from "next/link";
import { History, PackagePlus, Search, SlidersHorizontal } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { Badge, EmptyState, PageHeader, btnPrimary, btnSecondary, inputClass, linkAction } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { formatNumber } from "@/lib/format";
import { PAGE_SIZE, UUID_RE, parsePage, sanitizeSearch } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok — ATK Management System" };

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; low?: string; page?: string }>;
}) {
  const profile = await requireProfile();
  const sp = await searchParams;

  const q = sanitizeSearch(sp.q);
  const page = parsePage(sp.page);
  const category = UUID_RE.test(sp.category ?? "") ? (sp.category as string) : "";
  const lowOnly = sp.low === "1";
  const canManage = profile.role === "super_admin" || profile.role === "admin_atk";
  const isSuper = profile.role === "super_admin";

  const supabase = await createClient();
  let query = supabase
    .from("v_products")
    .select("id, sku, name, category_name, current_stock, min_stock, base_unit, is_low_stock", { count: "exact" })
    .eq("status", "active")
    .order("name")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (q) query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%`);
  if (category) query = query.eq("category_id", category);
  if (lowOnly) query = query.eq("is_low_stock", true);

  const [{ data: products, count }, { data: categories }] = await Promise.all([
    query,
    supabase.from("categories").select("id, name").eq("is_active", true).order("name"),
  ]);

  const params: Record<string, string> = {};
  if (q) params.q = q;
  if (category) params.category = category;
  if (lowOnly) params.low = "1";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stok"
        description="Saldo stok setiap produk dalam satuan dasar."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/inventory/movements" className={btnSecondary}>
              <History className="h-4 w-4" /> Pergerakan Stok
            </Link>
            {isSuper && (
              <Link href="/inventory/adjust" className={btnSecondary}>
                <SlidersHorizontal className="h-4 w-4" /> Penyesuaian
              </Link>
            )}
            {canManage && (
              <Link href="/inventory/incoming" className={btnPrimary}>
                <PackagePlus className="h-4 w-4" /> Stok Masuk
              </Link>
            )}
          </div>
        }
      />

      <form method="get" className="grid gap-3 sm:grid-cols-[1fr_12rem_auto_auto]">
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
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="low" value="1" defaultChecked={lowOnly} /> Stok menipis saja
        </label>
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
                <th className="px-5 py-3 font-medium">Produk</th>
                <th className="px-5 py-3 font-medium">Kategori</th>
                <th className="px-5 py-3 text-right font-medium">Stok</th>
                <th className="px-5 py-3 text-right font-medium">Minimum</th>
                <th className="px-5 py-3 font-medium">Kondisi</th>
                <th className="px-5 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 text-slate-500">{p.sku}</td>
                  <td className="px-5 py-3 font-medium text-slate-900">{p.name}</td>
                  <td className="px-5 py-3 text-slate-700">{p.category_name ?? "-"}</td>
                  <td className="px-5 py-3 text-right font-medium text-slate-900">
                    {formatNumber(p.current_stock)} {p.base_unit}
                  </td>
                  <td className="px-5 py-3 text-right text-slate-500">{formatNumber(p.min_stock)}</td>
                  <td className="px-5 py-3">
                    {p.current_stock <= 0 ? (
                      <Badge tone="red">Habis</Badge>
                    ) : p.is_low_stock ? (
                      <Badge tone="orange">Menipis</Badge>
                    ) : (
                      <Badge tone="green">Aman</Badge>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-4 whitespace-nowrap">
                      <Link href={`/inventory/movements?product=${p.id}`} className={linkAction}>Riwayat</Link>
                      {canManage && (
                        <Link href={`/inventory/incoming?product=${p.id}`} className={linkAction}>Masuk</Link>
                      )}
                      {isSuper && (
                        <Link href={`/inventory/adjust?product=${p.id}`} className={linkAction}>Sesuaikan</Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} basePath="/inventory" params={params} />
    </div>
  );
}
