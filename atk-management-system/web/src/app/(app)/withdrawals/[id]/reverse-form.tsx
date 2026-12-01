"use client";

import { useActionState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { inputClass } from "@/components/ui";
import type { ActionState } from "@/lib/action-state";
import { reverseWithdrawalAction } from "../actions";

export function ReverseForm({ id, transactionNo }: { id: string; transactionNo: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(reverseWithdrawalAction, {});

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Batalkan transaksi ${transactionNo}? Stok akan dikembalikan dan tindakan ini tercatat permanen.`)) {
          e.preventDefault();
        }
      }}
      className="space-y-3 rounded-xl border border-red-200 bg-red-50/50 p-5"
    >
      <div>
        <h2 className="text-sm font-semibold text-red-800">Batalkan transaksi</h2>
        <p className="text-xs text-red-700/80">
          Transaksi tidak dihapus: stok dikembalikan lewat pergerakan pembatalan dan seluruh jejak tetap tersimpan.
        </p>
      </div>
      <input type="hidden" name="id" value={id} />
      <textarea
        name="reason"
        rows={2}
        required
        minLength={5}
        maxLength={300}
        placeholder="Alasan pembatalan (wajib)"
        className={inputClass}
      />
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.success && <p role="status" className="text-sm text-emerald-700">{state.success}</p>}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
        Batalkan transaksi
      </button>
    </form>
  );
}
