import { History, Loader2 } from "lucide-react";
import { formatDate, formatIDR } from "@/lib/format";
import type { EmployeeHistory } from "../actions";

// Panel ringkas riwayat pengambilan karyawan — seluruh angka dari transaksi nyata di database.
export function EmployeeHistoryPanel({
  loading,
  error,
  history,
}: {
  loading: boolean;
  error: string | null;
  history: EmployeeHistory | null;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-slate-50 p-4" aria-live="polite">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <History className="h-4 w-4 text-slate-500" /> Riwayat pengambilan karyawan
      </h3>

      {loading && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Memuat riwayat...
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && history && history.transaction_count === 0 && (
        <p className="text-sm text-slate-500">Karyawan ini belum pernah mengambil ATK.</p>
      )}

      {!loading && !error && history && history.transaction_count > 0 && (
        <div className="space-y-3">
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Terakhir mengambil</dt>
              <dd className="font-medium text-slate-900">{formatDate(history.last_transaction_date)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Jumlah transaksi</dt>
              <dd className="font-medium text-slate-900">{history.transaction_count}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Total pengeluaran</dt>
              <dd className="font-medium text-slate-900">{formatIDR(history.total_spent)}</dd>
            </div>
          </dl>

          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
            {history.recent.map((t, idx) => (
              <li key={t.id}>
                <details open={idx === 0}>
                  <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-700">
                      {formatDate(t.transaction_date)} · <span className="text-xs text-slate-500">{t.transaction_no}</span>
                    </span>
                    <span className="font-medium text-slate-900">{formatIDR(t.total_amount)}</span>
                  </summary>
                  <ul className="space-y-1 px-3 pb-3 text-xs text-slate-600">
                    {(t.items ?? []).map((it, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span>
                          {it.product_name} — {it.quantity} {it.unit_name} × {formatIDR(it.unit_price)}
                        </span>
                        <span>{formatIDR(it.subtotal)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Menampilkan 5 transaksi terakhir. Transaksi yang dibatalkan tidak dihitung.</p>
        </div>
      )}
    </section>
  );
}
