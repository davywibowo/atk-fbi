import Link from "next/link";
import { AlertTriangle, Banknote, Boxes, ClipboardList, Package } from "lucide-react";
import { HBarChart, MonthlyChart } from "@/components/charts";
import { Badge, EmptyState, btnPrimary, btnSecondary, inputClass } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { datePresets, resolveRange } from "@/lib/dates";
import { formatDate, formatDateTime, formatIDR, formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Dashboard — ATK Management System" };

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type Summary = {
  active_products: number;
  total_stock: number;
  low_stock_count: number;
  transaction_count: number;
  total_expenditure: number;
};

function Card({ icon, label, value, tone = "slate" }: { icon: React.ReactNode; label: string; value: string; tone?: "slate" | "orange" | "green" }) {
  const color = tone === "orange" ? "text-orange-600" : tone === "green" ? "text-emerald-600" : "text-slate-500";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className={`flex items-center gap-2 text-sm ${color}`}>
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white ${className}`}>
      <h2 className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireProfile();
  const sp = await searchParams;
  const { from, to } = resolveRange(sp.from, sp.to);

  const supabase = await createClient();

  // Seluruh angka dihitung database dari data nyata (RLS berlaku)
  const [summaryRes, monthlyRes, deptRes, topRes, lowRes, inRes, wdRes] = await Promise.all([
    supabase.rpc("fn_dashboard_summary", { p_from: from, p_to: to }),
    supabase.rpc("fn_monthly_expenditure", { p_months: 12 }),
    supabase.rpc("fn_department_stats", { p_from: from, p_to: to }),
    supabase.rpc("fn_top_products", { p_from: from, p_to: to, p_limit: 8 }),
    supabase
      .from("v_products")
      .select("id, sku, name, current_stock, min_stock, base_unit")
      .eq("is_low_stock", true)
      .order("current_stock", { ascending: true })
      .limit(8),
    supabase
      .from("stock_movements")
      .select("id, quantity_base, input_quantity, input_unit_name, created_at, products(name, product_units(unit_name, is_base)), profiles(full_name)")
      .eq("movement_type", "in")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("transactions")
      .select("id, transaction_no, transaction_date, employee_name, department_name, total_amount")
      .eq("status", "completed")
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const summary = (summaryRes.data ?? {
    active_products: 0, total_stock: 0, low_stock_count: 0, transaction_count: 0, total_expenditure: 0,
  }) as Summary;
  const monthly = ((monthlyRes.data ?? []) as { period: string; total: number | string; tx_count: number }[]).map((m) => ({
    ...m, total: Number(m.total),
  }));
  const depts = ((deptRes.data ?? []) as { department_name: string; total: number | string; tx_count: number }[]).map((d) => ({
    name: d.department_name, value: Number(d.total),
  }));
  const top = (topRes.data ?? []) as { product_id: string; product_name: string; base_unit: string; qty_base: number; tx_count: number }[];
  const lowStock = lowRes.data ?? [];
  const stockIn = (inRes.data ?? []) as unknown as {
    id: string; quantity_base: number; input_quantity: number | null; input_unit_name: string | null; created_at: string;
    products: One<{ name: string; product_units: { unit_name: string; is_base: boolean }[] }>;
    profiles: One<{ full_name: string }>;
  }[];
  const recent = wdRes.data ?? [];
  const hasError = [summaryRes, monthlyRes, deptRes, topRes].some((r) => r.error);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">
            Periode analitik: {formatDate(from)} – {formatDate(to)}
          </p>
        </div>

        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-xs text-slate-500">
            Dari
            <input type="date" name="from" defaultValue={from} className={inputClass} />
          </label>
          <label className="space-y-1 text-xs text-slate-500">
            Sampai
            <input type="date" name="to" defaultValue={to} className={inputClass} />
          </label>
          <button type="submit" className={btnPrimary}>Terapkan</button>
        </form>
      </div>

      <div className="flex flex-wrap gap-2">
        {datePresets().map((p) => (
          <Link key={p.label} href={`/dashboard?from=${p.from}&to=${p.to}`} className={`${btnSecondary} !px-3 !py-1.5 !text-xs`}>
            {p.label}
          </Link>
        ))}
      </div>

      {hasError && (
        <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Sebagian data dashboard tidak dapat dimuat. Pastikan migrasi database terbaru sudah diterapkan.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card icon={<Package className="h-4 w-4" />} label="Produk aktif" value={formatNumber(summary.active_products)} />
        <Card icon={<Boxes className="h-4 w-4" />} label="Total stok (satuan dasar)" value={formatNumber(summary.total_stock)} />
        <Card icon={<ClipboardList className="h-4 w-4" />} label="Transaksi pada periode" value={formatNumber(summary.transaction_count)} />
        <Card icon={<Banknote className="h-4 w-4" />} label="Pengeluaran ATK" value={formatIDR(summary.total_expenditure)} tone="green" />
        <Card icon={<AlertTriangle className="h-4 w-4" />} label="Stok menipis" value={formatNumber(summary.low_stock_count)} tone="orange" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Pengeluaran per bulan (12 bulan terakhir)" className="lg:col-span-2">
          <div className="p-4">
            {monthly.some((m) => m.total > 0) ? <MonthlyChart data={monthly} /> : <EmptyState message="Belum ada transaksi." />}
          </div>
        </Panel>

        <Panel title="Pengambilan per departemen">
          <div className="p-4">
            {depts.length > 0 ? (
              <HBarChart data={depts} format="idr" unitLabel="Pengeluaran" />
            ) : (
              <EmptyState message="Tidak ada transaksi pada periode ini." />
            )}
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Produk paling sering diambil">
          <div className="p-4">
            {top.length > 0 ? (
              <>
                <HBarChart
                  data={top.map((t) => ({ name: t.product_name, value: t.tx_count }))}
                  format="number"
                  color="#475569"
                  unitLabel="Jumlah transaksi"
                />
                <p className="mt-2 text-xs text-slate-500">
                  Jumlah transaksi yang memuat produk tersebut pada periode terpilih.
                </p>
              </>
            ) : (
              <EmptyState message="Tidak ada transaksi pada periode ini." />
            )}
          </div>
        </Panel>

        <Panel title="Peringatan stok menipis">
          {lowStock.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {lowStock.map((p) => (
                <li key={p.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.sku}</p>
                  </div>
                  <p className="font-medium text-orange-600">
                    {formatNumber(p.current_stock)} {p.base_unit}
                    <span className="ml-1 text-xs font-normal text-slate-500">(min. {formatNumber(p.min_stock)})</span>
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState message="Semua stok masih di atas batas minimum." />
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Stok masuk terbaru">
          {stockIn.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {stockIn.map((m) => {
                const p = first(m.products);
                const base = p?.product_units?.find((u) => u.is_base)?.unit_name ?? "";
                return (
                  <li key={m.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{p?.name ?? "-"}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateTime(m.created_at)} · {first(m.profiles)?.full_name || "-"}
                      </p>
                    </div>
                    <div className="text-right">
                      <Badge tone="green">+{formatNumber(m.quantity_base)} {base}</Badge>
                      {m.input_quantity && m.input_unit_name && (
                        <p className="mt-0.5 text-xs text-slate-500">{formatNumber(m.input_quantity)} {m.input_unit_name}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState message="Belum ada stok masuk." />
          )}
        </Panel>

        <Panel title="Pengambilan terbaru">
          {recent.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {recent.map((t) => (
                <li key={t.id}>
                  <Link href={`/history/${t.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <div>
                      <p className="font-medium text-slate-900">{t.employee_name}</p>
                      <p className="text-xs text-slate-500">
                        {t.department_name} · {formatDate(t.transaction_date)} · {t.transaction_no}
                      </p>
                    </div>
                    <p className="font-medium text-slate-900">{formatIDR(t.total_amount)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState message="Belum ada transaksi pengambilan." />
          )}
        </Panel>
      </div>
    </div>
  );
}
