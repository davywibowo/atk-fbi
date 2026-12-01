import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { Badge, EmptyState, PageHeader, btnPrimary, btnSecondary, inputClass } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { formatCell, isNumericCol } from "@/lib/report-format";
import { REPORT_META, computeTotals, getReport, isReportType, parseFilters, type Sheet } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";

const PREVIEW_ROWS = 200;

function SheetTable({ sheet, limit }: { sheet: Sheet; limit?: number }) {
  const rows = limit ? sheet.rows.slice(0, limit) : sheet.rows;
  const totals = computeTotals(sheet);
  const hasTotals = sheet.showTotals && Object.keys(totals).length > 0;

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      {sheet.rows.length === 0 ? (
        <EmptyState message="Tidak ada data untuk filter ini." />
      ) : (
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              {sheet.columns.map((c) => (
                <th key={c.key} className={`whitespace-nowrap px-4 py-3 font-medium ${isNumericCol(c) ? "text-right" : ""}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={i}>
                {sheet.columns.map((c) => (
                  <td key={c.key} className={`px-4 py-2.5 text-slate-800 ${isNumericCol(c) ? "whitespace-nowrap text-right" : ""}`}>
                    {formatCell(c, r[c.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {hasTotals && (
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                {sheet.columns.map((c, i) => (
                  <td key={c.key} className={`px-4 py-3 ${isNumericCol(c) ? "whitespace-nowrap text-right" : ""}`}>
                    {c.key in totals ? formatCell(c, totals[c.key]) : i === 0 ? "TOTAL" : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </div>
  );
}

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const profile = await requireProfile();
  const { type } = await params;
  if (!isReportType(type)) notFound();

  const sp = await searchParams;
  const f = parseFilters(sp);
  const meta = REPORT_META[type];
  const has = (k: (typeof meta.filters)[number]) => meta.filters.includes(k);
  const canExport = profile.role === "super_admin" || profile.role === "admin_atk";

  const supabase = await createClient();
  const [report, employees, departments, products, categories] = await Promise.all([
    getReport(type, f),
    has("employee") ? supabase.from("employees").select("id, full_name").order("full_name").limit(1000) : null,
    has("department") ? supabase.from("departments").select("id, name").order("name") : null,
    has("product") ? supabase.from("products").select("id, name, sku").order("name").limit(1000) : null,
    has("category") ? supabase.from("categories").select("id, name").order("name") : null,
  ]);

  // Query string ekspor = filter aktif (bulan mengesampingkan rentang tanggal)
  const qs = new URLSearchParams();
  if (has("period")) {
    if (f.month) qs.set("month", f.month);
    else {
      qs.set("from", f.from);
      qs.set("to", f.to);
    }
  }
  if (has("employee") && f.employee) qs.set("employee", f.employee);
  if (has("department") && f.department) qs.set("department", f.department);
  if (has("product") && f.product) qs.set("product", f.product);
  if (has("category") && f.category) qs.set("category", f.category);

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.description}
        action={
          <div className="flex gap-2">
            <Link href="/reports" className={btnSecondary}>Semua Laporan</Link>
            {canExport && (
              <a href={`/reports/${type}/export?${qs.toString()}`} className={btnPrimary}>
                <Download className="h-4 w-4" /> Ekspor Excel
              </a>
            )}
          </div>
        }
      />

      <form method="get" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {has("period") && (
            <>
              <label className="space-y-1 text-xs text-slate-500">
                Dari tanggal
                <input type="date" name="from" defaultValue={f.month ? "" : f.from} className={inputClass} />
              </label>
              <label className="space-y-1 text-xs text-slate-500">
                Sampai tanggal
                <input type="date" name="to" defaultValue={f.month ? "" : f.to} className={inputClass} />
              </label>
              <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
                Atau bulan &amp; tahun (mengabaikan rentang tanggal)
                <input type="month" name="month" defaultValue={f.month} className={inputClass} />
              </label>
            </>
          )}
          {employees?.data && (
            <select name="employee" defaultValue={f.employee} className={inputClass} aria-label="Karyawan">
              <option value="">Semua karyawan</option>
              {employees.data.map((e) => (
                <option key={e.id} value={e.id}>{e.full_name}</option>
              ))}
            </select>
          )}
          {departments?.data && (
            <select name="department" defaultValue={f.department} className={inputClass} aria-label="Departemen">
              <option value="">Semua departemen</option>
              {departments.data.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          )}
          {products?.data && (
            <select name="product" defaultValue={f.product} className={inputClass} aria-label="Produk">
              <option value="">Semua produk</option>
              {products.data.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
              ))}
            </select>
          )}
          {categories?.data && (
            <select name="category" defaultValue={f.category} className={inputClass} aria-label="Kategori">
              <option value="">Semua kategori</option>
              {categories.data.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex gap-2">
          <button type="submit" className={btnSecondary}>Terapkan filter</button>
          <Link href={`/reports/${type}`} className={btnSecondary}>Atur ulang</Link>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <Badge tone="slate">{report.main.rows.length} baris</Badge>
        {has("period") ? (
          <span>Periode {formatDate(f.from)} – {formatDate(f.to)}</span>
        ) : (
          <span>Posisi saat ini</span>
        )}
        {report.truncated && (
          <Badge tone="orange">Data dipotong pada 20.000 baris — persempit filter</Badge>
        )}
      </div>

      <SheetTable sheet={report.main} limit={PREVIEW_ROWS} />
      {report.main.rows.length > PREVIEW_ROWS && (
        <p className="-mt-3 text-xs text-slate-500">
          Menampilkan {PREVIEW_ROWS} dari {report.main.rows.length} baris. File Excel memuat seluruh baris sesuai filter.
        </p>
      )}

      {report.extra && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">{report.extra.title}</h2>
          <SheetTable sheet={report.extra} />
        </section>
      )}
    </div>
  );
}
