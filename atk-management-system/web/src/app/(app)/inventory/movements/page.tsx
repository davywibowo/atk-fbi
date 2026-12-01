import Link from "next/link";
import { Badge, EmptyState, PageHeader, btnSecondary, inputClass } from "@/components/ui";
import { Pagination } from "@/components/pagination";
import { requireProfile } from "@/lib/auth";
import { formatDateTime, formatNumber } from "@/lib/format";
import { MOVEMENT_REASON_LABEL, MOVEMENT_TYPE_LABEL } from "@/lib/labels";
import { PAGE_SIZE, UUID_RE, parsePage } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Pergerakan Stok — ATK Management System" };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = ["in", "out", "adjustment", "reversal"] as const;
const TYPE_TONE = { in: "green", out: "orange", adjustment: "slate", reversal: "slate" } as const;

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type Row = {
  id: string;
  movement_type: (typeof TYPES)[number];
  reason: string;
  quantity_base: number;
  input_quantity: number | null;
  input_unit_name: string | null;
  stock_before: number;
  stock_after: number;
  notes: string | null;
  supplier: string | null;
  created_at: string;
  products: One<{ name: string; sku: string; product_units: { unit_name: string; is_base: boolean }[] }>;
  profiles: One<{ full_name: string }>;
  transactions: One<{ transaction_no: string }>;
};

export default async function MovementsPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string; type?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireProfile();
  const sp = await searchParams;

  const page = parsePage(sp.page);
  const product = UUID_RE.test(sp.product ?? "") ? (sp.product as string) : "";
  const type = TYPES.find((t) => t === sp.type) ?? "";
  const from = DATE_RE.test(sp.from ?? "") ? (sp.from as string) : "";
  const to = DATE_RE.test(sp.to ?? "") ? (sp.to as string) : "";

  const supabase = await createClient();
  let query = supabase
    .from("stock_movements")
    .select(
      "id, movement_type, reason, quantity_base, input_quantity, input_unit_name, stock_before, stock_after, notes, supplier, created_at, products(name, sku, product_units(unit_name, is_base)), profiles(full_name), transactions(transaction_no)",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (product) query = query.eq("product_id", product);
  if (type) query = query.eq("movement_type", type);
  // Tanggal dibaca sebagai hari kalender WIB
  if (from) query = query.gte("created_at", `${from}T00:00:00+07:00`);
  if (to) query = query.lte("created_at", `${to}T23:59:59.999+07:00`);

  const [{ data, count }, { data: productList }] = await Promise.all([
    query,
    supabase.from("products").select("id, name, sku").order("name").limit(1000),
  ]);
  const rows = (data ?? []) as unknown as Row[];

  const params: Record<string, string> = {};
  if (product) params.product = product;
  if (type) params.type = type;
  if (from) params.from = from;
  if (to) params.to = to;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pergerakan Stok"
        description="Buku besar seluruh perubahan stok. Data bersifat permanen dan tidak dapat diubah."
        action={<Link href="/inventory" className={btnSecondary}>Kembali ke Stok</Link>}
      />

      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_9rem_9rem_auto]">
        <select name="product" defaultValue={product} className={inputClass} aria-label="Produk">
          <option value="">Semua produk</option>
          {(productList ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
          ))}
        </select>
        <select name="type" defaultValue={type} className={inputClass} aria-label="Jenis">
          <option value="">Semua jenis</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>{MOVEMENT_TYPE_LABEL[t]}</option>
          ))}
        </select>
        <input type="date" name="from" defaultValue={from} className={inputClass} aria-label="Dari tanggal" />
        <input type="date" name="to" defaultValue={to} className={inputClass} aria-label="Sampai tanggal" />
        <button type="submit" className={btnSecondary}>Terapkan</button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {rows.length === 0 ? (
          <EmptyState message="Belum ada pergerakan stok untuk filter ini." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Waktu</th>
                <th className="px-5 py-3 font-medium">Produk</th>
                <th className="px-5 py-3 font-medium">Jenis</th>
                <th className="px-5 py-3 text-right font-medium">Jumlah</th>
                <th className="px-5 py-3 text-right font-medium">Stok</th>
                <th className="px-5 py-3 font-medium">Keterangan</th>
                <th className="px-5 py-3 font-medium">Oleh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const prod = first(r.products);
                const base = prod?.product_units?.find((u) => u.is_base)?.unit_name ?? "";
                const user = first(r.profiles);
                const tx = first(r.transactions);
                const positive = r.quantity_base > 0;
                const detail = [
                  MOVEMENT_REASON_LABEL[r.reason] ?? r.reason,
                  tx?.transaction_no,
                  r.supplier && `Supplier: ${r.supplier}`,
                  r.notes,
                ].filter(Boolean);

                return (
                  <tr key={r.id} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3 text-slate-600">{formatDateTime(r.created_at)}</td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{prod?.name ?? "-"}</p>
                      <p className="text-xs text-slate-500">{prod?.sku}</p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={TYPE_TONE[r.movement_type]}>{MOVEMENT_TYPE_LABEL[r.movement_type]}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <p className={`font-medium ${positive ? "text-emerald-600" : "text-orange-600"}`}>
                        {positive ? "+" : ""}{formatNumber(r.quantity_base)} {base}
                      </p>
                      {r.input_quantity && r.input_unit_name && (
                        <p className="text-xs text-slate-500">{formatNumber(r.input_quantity)} {r.input_unit_name}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-slate-600">
                      {formatNumber(r.stock_before)} → <span className="font-medium text-slate-900">{formatNumber(r.stock_after)}</span>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{detail.join(" · ")}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-600">{user?.full_name || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} basePath="/inventory/movements" params={params} />
    </div>
  );
}
