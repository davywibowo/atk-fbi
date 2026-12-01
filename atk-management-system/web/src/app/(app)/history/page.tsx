import Link from "next/link";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { Badge, EmptyState, PageHeader, btnSecondary, inputClass, linkAction } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { isValidDate, monthEnd } from "@/lib/dates";
import { formatDate, formatIDR } from "@/lib/format";
import { PAGE_SIZE, UUID_RE, parsePage, sanitizeSearch } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Riwayat Transaksi — ATK Management System" };

type SP = {
  q?: string;
  department?: string;
  product?: string;
  from?: string;
  to?: string;
  month?: string;
  status?: string;
  sort?: string;
  dir?: string;
  page?: string;
};

const SORTABLE = ["transaction_date", "transaction_no", "employee_name", "department_name", "total_amount"] as const;
type SortCol = (typeof SORTABLE)[number];
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export default async function HistoryPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireProfile(); // semua peran aktif boleh melihat riwayat
  const sp = await searchParams;

  const q = sanitizeSearch(sp.q);
  const page = parsePage(sp.page);
  const department = UUID_RE.test(sp.department ?? "") ? (sp.department as string) : "";
  const product = UUID_RE.test(sp.product ?? "") ? (sp.product as string) : "";
  const status = sp.status === "completed" || sp.status === "reversed" ? sp.status : "";
  const sort: SortCol = SORTABLE.find((c) => c === sp.sort) ?? "transaction_date";
  const dir = sp.dir === "asc" ? "asc" : "desc";

  // Filter bulan & tahun mengesampingkan rentang tanggal
  const month = MONTH_RE.test(sp.month ?? "") ? (sp.month as string) : "";
  const from = month ? `${month}-01` : isValidDate(sp.from) ? sp.from : "";
  const to = month ? monthEnd(month) : isValidDate(sp.to) ? sp.to : "";

  const supabase = await createClient();

  const select =
    "id, transaction_no, transaction_date, employee_name, department_name, total_amount, status, creator:profiles!transactions_created_by_fkey(full_name)" +
    (product ? ", transaction_details!inner(product_id)" : "");

  let query = supabase
    .from("transactions")
    .select(select, { count: "exact" })
    .order(sort, { ascending: dir === "asc" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (q) query = query.ilike("employee_name", `%${q}%`);
  if (department) query = query.eq("department_id", department);
  if (product) query = query.eq("transaction_details.product_id", product);
  if (from) query = query.gte("transaction_date", from);
  if (to) query = query.lte("transaction_date", to);
  if (status) query = query.eq("status", status);

  const [{ data, count }, { data: summary }, { data: departments }, { data: products }] = await Promise.all([
    query,
    supabase.rpc("fn_history_summary", {
      p_q: q || null,
      p_department: department || null,
      p_product: product || null,
      p_from: from || null,
      p_to: to || null,
      p_status: status || null,
    }),
    supabase.from("departments").select("id, name").order("name"),
    supabase.from("products").select("id, name, sku").order("name").limit(1000),
  ]);

  const rows = (data ?? []) as unknown as {
    id: string;
    transaction_no: string;
    transaction_date: string;
    employee_name: string;
    department_name: string;
    total_amount: number | string;
    status: "completed" | "reversed";
    creator: One<{ full_name: string }>;
  }[];
  const sum = (summary ?? { count: 0, total: 0 }) as { count: number; total: number };

  // Parameter filter yang dipertahankan saat pindah halaman / ganti urutan
  const base: Record<string, string> = {};
  if (q) base.q = q;
  if (department) base.department = department;
  if (product) base.product = product;
  if (month) base.month = month;
  else {
    if (from) base.from = from;
    if (to) base.to = to;
  }
  if (status) base.status = status;

  const sortHref = (col: SortCol) => {
    const next = sort === col && dir === "desc" ? "asc" : "desc";
    return `/history?${new URLSearchParams({ ...base, sort: col, dir: next }).toString()}`;
  };
  const pageParams = { ...base, ...(sp.sort ? { sort, dir } : {}) };

  const SortTh = ({ col, label, right }: { col: SortCol; label: string; right?: boolean }) => (
    <th className={`px-5 py-3 font-medium ${right ? "text-right" : ""}`} aria-sort={sort === col ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <Link href={sortHref(col)} className="inline-flex items-center gap-1 hover:text-slate-900">
        {label}
        {sort === col && (dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </Link>
    </th>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Riwayat Transaksi" description="Seluruh transaksi pengambilan ATK. Data tidak pernah dihapus permanen." />

      <form method="get" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input name="q" defaultValue={q} placeholder="Cari nama karyawan..." className={`${inputClass} pl-9`} />
          </div>
          <select name="department" defaultValue={department} className={inputClass} aria-label="Departemen">
            <option value="">Semua departemen</option>
            {(departments ?? []).map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select name="product" defaultValue={product} className={inputClass} aria-label="Produk">
            <option value="">Semua produk</option>
            {(products ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
            ))}
          </select>
          <select name="status" defaultValue={status} className={inputClass} aria-label="Status">
            <option value="">Semua status</option>
            <option value="completed">Selesai</option>
            <option value="reversed">Dibatalkan</option>
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto] lg:items-end">
          <label className="space-y-1 text-xs text-slate-500">
            Dari tanggal
            <input type="date" name="from" defaultValue={month ? "" : from} className={inputClass} />
          </label>
          <label className="space-y-1 text-xs text-slate-500">
            Sampai tanggal
            <input type="date" name="to" defaultValue={month ? "" : to} className={inputClass} />
          </label>
          <label className="space-y-1 text-xs text-slate-500">
            Atau pilih bulan &amp; tahun (mengabaikan rentang)
            <input type="month" name="month" defaultValue={month} className={inputClass} />
          </label>
          <button type="submit" className={btnSecondary}>Terapkan</button>
          <Link href="/history" className={btnSecondary}>Atur ulang</Link>
        </div>
      </form>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Transaksi sesuai filter</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{sum.count}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total pengeluaran (tidak termasuk yang dibatalkan)</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{formatIDR(sum.total)}</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {rows.length === 0 ? (
          <EmptyState message="Tidak ada transaksi yang cocok dengan filter." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <SortTh col="transaction_no" label="No. Transaksi" />
                <SortTh col="transaction_date" label="Tanggal" />
                <SortTh col="employee_name" label="Karyawan" />
                <SortTh col="department_name" label="Departemen" />
                <SortTh col="total_amount" label="Total" right />
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Dicatat oleh</th>
                <th className="px-5 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-900">{t.transaction_no}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-slate-600">{formatDate(t.transaction_date)}</td>
                  <td className="px-5 py-3 text-slate-900">{t.employee_name}</td>
                  <td className="px-5 py-3 text-slate-600">{t.department_name}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-right text-slate-900">{formatIDR(t.total_amount)}</td>
                  <td className="px-5 py-3">
                    <Badge tone={t.status === "completed" ? "green" : "red"}>
                      {t.status === "completed" ? "Selesai" : "Dibatalkan"}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-slate-600">{first(t.creator)?.full_name || "-"}</td>
                  <td className="px-5 py-3 text-right">
                    <Link href={`/history/${t.id}`} className={linkAction}>Detail</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} basePath="/history" params={pageParams} />
    </div>
  );
}
