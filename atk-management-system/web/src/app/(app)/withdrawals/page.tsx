import Link from "next/link";
import { ClipboardPen } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { Badge, EmptyState, PageHeader, btnPrimary, linkAction } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { formatDate, formatIDR } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Daftar Pengambilan — ATK Management System" };

export default async function WithdrawalsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole(["super_admin", "admin_atk"]);
  const page = parsePage((await searchParams).page);

  const supabase = await createClient();
  const { data, count } = await supabase
    .from("transactions")
    .select("id, transaction_no, transaction_date, employee_name, department_name, total_amount, status", {
      count: "exact",
    })
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Pengambilan"
        description="Pengambilan ATK terbaru. Pencarian dan filter lengkap ada di Riwayat Transaksi."
        action={
          <Link href="/withdrawals/create" className={btnPrimary}>
            <ClipboardPen className="h-4 w-4" /> Catat Pengambilan
          </Link>
        }
      />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {!data || data.length === 0 ? (
          <EmptyState message="Belum ada transaksi pengambilan." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">No. Transaksi</th>
                <th className="px-5 py-3 font-medium">Tanggal</th>
                <th className="px-5 py-3 font-medium">Karyawan</th>
                <th className="px-5 py-3 font-medium">Departemen</th>
                <th className="px-5 py-3 text-right font-medium">Total</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((t) => (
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
                  <td className="px-5 py-3 text-right">
                    <Link href={`/withdrawals/${t.id}`} className={linkAction}>Detail</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} basePath="/withdrawals" params={{}} />
    </div>
  );
}
