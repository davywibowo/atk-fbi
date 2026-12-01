"use client";

import { useActionState, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Modal } from "@/components/modal";
import { btnPrimary, btnSecondary, inputClass, linkAction } from "@/components/ui";
import type { ActionState } from "@/lib/action-state";
import { saveEmployeeAction, setEmployeeStatusAction } from "./actions";

export type Dept = { id: string; name: string };
export type EmployeeRow = {
  id: string;
  employee_code: string | null;
  full_name: string;
  department_id: string;
  status: "active" | "inactive";
};

function EmployeeFormModal({
  open,
  onClose,
  departments,
  employee,
}: {
  open: boolean;
  onClose: () => void;
  departments: Dept[];
  employee: EmployeeRow | null;
}) {
  return (
    <Modal open={open} onClose={onClose} title={employee ? "Edit Karyawan" : "Tambah Karyawan"}>
      <EmployeeForm onDone={onClose} departments={departments} employee={employee} />
    </Modal>
  );
}

function EmployeeForm({
  onDone,
  departments,
  employee,
}: {
  onDone: () => void;
  departments: Dept[];
  employee: EmployeeRow | null;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveEmployeeAction, {});

  useEffect(() => {
    if (state.success) onDone();
  }, [state.success, onDone]);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={employee?.id ?? ""} />

      <div className="space-y-1.5">
        <label htmlFor="fullName" className="text-sm font-medium text-slate-700">
          Nama lengkap
        </label>
        <input id="fullName" name="fullName" defaultValue={employee?.full_name ?? ""} required autoFocus className={inputClass} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="employeeCode" className="text-sm font-medium text-slate-700">
          ID karyawan <span className="font-normal text-slate-400">(opsional)</span>
        </label>
        <input id="employeeCode" name="employeeCode" defaultValue={employee?.employee_code ?? ""} className={inputClass} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="departmentId" className="text-sm font-medium text-slate-700">
          Departemen
        </label>
        <select id="departmentId" name="departmentId" defaultValue={employee?.department_id ?? ""} required className={inputClass}>
          <option value="" disabled>
            Pilih departemen
          </option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      <input type="hidden" name="status" value={employee?.status ?? "active"} />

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

export function AddEmployeeButton({ departments }: { departments: Dept[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={btnPrimary}>
        <Plus className="h-4 w-4" /> Tambah Karyawan
      </button>
      <EmployeeFormModal open={open} onClose={() => setOpen(false)} departments={departments} employee={null} />
    </>
  );
}

export function EmployeeRowActions({ employee, departments }: { employee: EmployeeRow; departments: Dept[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(setEmployeeStatusAction, {});
  const next = employee.status === "active" ? "inactive" : "active";

  return (
    <div className="flex items-center justify-end gap-4">
      <button onClick={() => setOpen(true)} className={linkAction}>
        Edit
      </button>
      <form
        action={action}
        onSubmit={(e) => {
          if (next === "inactive" && !confirm(`Nonaktifkan ${employee.full_name}? Riwayat transaksinya tetap tersimpan.`)) {
            e.preventDefault();
          }
        }}
      >
        <input type="hidden" name="id" value={employee.id} />
        <input type="hidden" name="status" value={next} />
        <button type="submit" disabled={pending} className={linkAction}>
          {next === "inactive" ? "Nonaktifkan" : "Aktifkan"}
        </button>
      </form>
      {state.error && <span className="text-xs text-red-600">{state.error}</span>}
      <EmployeeFormModal open={open} onClose={() => setOpen(false)} departments={departments} employee={employee} />
    </div>
  );
}
