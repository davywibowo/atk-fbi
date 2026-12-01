import { Badge } from "@/components/ui";
import { formatDate, formatDateTime, formatIDR, formatNumber } from "@/lib/format";
import type { TransactionDetail } from "@/lib/transactions";

// Tampilan baca-saja satu transaksi (header, baris, total, harga snapshot)
export function TransactionView({ tx }: { tx: TransactionDetail }) {
  const reversed = tx.status === "reversed";

  return (
    <>
      {reversed && (
        <div role="status" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-semibold">Transaksi ini telah dibatalkan</p>
          <p className="mt-1">
            Oleh {tx.reverserName || "-"} pada {formatDateTime(tx.reversed_at)}. Alasan: {tx.reversal_reason}
          </p>
        </div>
      )}

      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs text-slate-500">Tanggal transaksi</p>
          <p className="font-medium text-slate-900">{formatDate(tx.transaction_date)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Status</p>
          <Badge tone={reversed ? "red" : "green"}>{reversed ? "Dibatalkan" : "Selesai"}</Badge>
        </div>
        <div>
          <p className="text-xs text-slate-500">Karyawan</p>
          <p className="font-medium text-slate-900">{tx.employee_name}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Departemen</p>
          <p className="font-medium text-slate-900">{tx.department_name}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Dicatat oleh</p>
          <p className="font-medium text-slate-900">{tx.creatorName || "-"}</p>
          <p className="text-xs text-slate-500">{formatDateTime(tx.created_at)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Catatan</p>
          <p className="text-slate-900">{tx.notes || "-"}</p>
        </div>
      </section>

      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3 font-medium">#</th>
              <th className="px-5 py-3 font-medium">Produk</th>
              <th className="px-5 py-3 text-right font-medium">Jumlah</th>
              <th className="px-5 py-3 text-right font-medium">Harga satuan</th>
              <th className="px-5 py-3 text-right font-medium">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tx.lines.map((l) => (
              <tr key={l.id}>
                <td className="px-5 py-3 text-slate-500">{l.line_no}</td>
                <td className="px-5 py-3">
                  <p className="font-medium text-slate-900">{l.product_name}</p>
                  <p className="text-xs text-slate-500">{l.product_sku}</p>
                </td>
                <td className="whitespace-nowrap px-5 py-3 text-right text-slate-900">
                  {formatNumber(l.quantity)} {l.unit_name}
                  {l.conversion_qty > 1 && (
                    <p className="text-xs text-slate-500">({formatNumber(l.quantity_base)} satuan dasar)</p>
                  )}
                </td>
                <td className="whitespace-nowrap px-5 py-3 text-right text-slate-700">{formatIDR(l.unit_price)}</td>
                <td className="whitespace-nowrap px-5 py-3 text-right font-medium text-slate-900">{formatIDR(l.subtotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50">
              <td colSpan={4} className="px-5 py-3 text-right text-sm font-semibold text-slate-900">Total</td>
              <td className="whitespace-nowrap px-5 py-3 text-right text-base font-semibold text-slate-900">
                {formatIDR(tx.total_amount)}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <p className="-mt-3 text-xs text-slate-500">
        Harga di atas adalah snapshot saat transaksi dan tidak berubah meskipun harga produk diperbarui.
      </p>
    </>
  );
}
