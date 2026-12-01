"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";
import { Modal } from "@/components/modal";
import { Badge, EmptyState, btnPrimary, btnSecondary, inputClass, linkAction } from "@/components/ui";
import type { ActionState } from "@/lib/action-state";

type Row = { id: string; name: string; is_active: boolean };
type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

function NameForm({
  noun,
  row,
  saveAction,
  onDone,
}: {
  noun: string;
  row: Row | null;
  saveAction: Action;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveAction, {});

  useEffect(() => {
    if (state.success) onDone();
  }, [state.success, onDone]);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={row?.id ?? ""} />
      <div className="space-y-1.5">
        <label htmlFor="name" className="text-sm font-medium text-slate-700">
          Nama {noun.toLowerCase()}
        </label>
        <input id="name" name="name" defaultValue={row?.name ?? ""} required autoFocus className={inputClass} />
      </div>
      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className={btnSecondary}>
          Batal
        </button>
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Simpan
        </button>
      </div>
    </form>
  );
}

function ToggleForm({ noun, row, toggleAction }: { noun: string; row: Row; toggleAction: Action }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(toggleAction, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (row.is_active && !confirm(`Nonaktifkan ${noun.toLowerCase()} "${row.name}"? Data lama tetap tersimpan.`)) {
          e.preventDefault();
        }
      }}
      className="inline"
    >
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="active" value={String(!row.is_active)} />
      <button type="submit" disabled={pending} className={linkAction}>
        {row.is_active ? "Nonaktifkan" : "Aktifkan"}
      </button>
      {state.error && <span className="ml-2 text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

export function MasterList({
  noun,
  rows,
  saveAction,
  toggleAction,
}: {
  noun: string;
  rows: Row[];
  saveAction: Action;
  toggleAction: Action;
}) {
  const [editing, setEditing] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const filtered = useMemo(
    () => rows.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase())),
    [rows, q]
  );
  const close = () => setOpen(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Cari ${noun.toLowerCase()}...`}
            className={`${inputClass} pl-9`}
          />
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
          className={btnPrimary}
        >
          <Plus className="h-4 w-4" /> Tambah {noun}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <EmptyState message={rows.length === 0 ? `Belum ada ${noun.toLowerCase()}.` : "Tidak ada hasil yang cocok."} />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Nama</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-3 font-medium text-slate-900">{r.name}</td>
                  <td className="px-5 py-3">
                    <Badge tone={r.is_active ? "green" : "slate"}>{r.is_active ? "Aktif" : "Nonaktif"}</Badge>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="flex items-center justify-end gap-4">
                      <button
                        onClick={() => {
                          setEditing(r);
                          setOpen(true);
                        }}
                        className={linkAction}
                      >
                        Edit
                      </button>
                      <ToggleForm noun={noun} row={r} toggleAction={toggleAction} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={open} onClose={close} title={editing ? `Edit ${noun}` : `Tambah ${noun}`}>
        <NameForm noun={noun} row={editing} saveAction={saveAction} onDone={close} />
      </Modal>
    </div>
  );
}
