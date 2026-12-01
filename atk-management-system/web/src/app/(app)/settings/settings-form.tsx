"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { btnPrimary, inputClass } from "@/components/ui";
import type { ActionState } from "@/lib/action-state";
import { saveSettingsAction } from "./actions";

export function SettingsForm({ companyName }: { companyName: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveSettingsAction, {});
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="companyName" className="text-sm font-medium text-slate-700">Nama perusahaan</label>
        <input id="companyName" name="companyName" defaultValue={companyName} required maxLength={100} className={inputClass} />
        <p className="text-xs text-slate-500">Ditampilkan pada bagian atas setiap laporan Excel.</p>
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state.success && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{state.success}</p>}
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        Simpan pengaturan
      </button>
    </form>
  );
}
