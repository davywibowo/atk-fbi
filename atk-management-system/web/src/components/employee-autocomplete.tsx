"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Loader2, Plus, Search, UserCheck, X } from "lucide-react";
import {
  createEmployeeInlineAction,
  searchEmployeesAction,
  type EmployeeOption,
} from "@/app/(app)/employees/actions";
import { btnPrimary, inputClass } from "@/components/ui";

// Autocomplete karyawan untuk form pengambilan:
//  * mengetik → saran dari karyawan terdaftar (tanpa data hardcode)
//  * memilih  → departemen terisi otomatis lewat onChange
//  * tidak ditemukan → buat karyawan baru langsung (anti duplikat di database)
export function EmployeeAutocomplete({
  value,
  onChange,
  departments,
}: {
  value: EmployeeOption | null;
  onChange: (employee: EmployeeOption | null) => void;
  departments: { id: string; name: string }[];
}) {
  const [text, setText] = useState("");
  const [options, setOptions] = useState<EmployeeOption[]>([]);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newDept, setNewDept] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const reqId = useRef(0);

  useEffect(() => {
    if (value || text.trim() === "") {
      setOptions([]);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchEmployeesAction(text);
        if (id === reqId.current) {
          setOptions(res);
          setHighlight(0);
        }
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [text, value]);

  const clean = text.trim().replace(/\s+/g, " ");
  const exact = options.some((o) => o.name.toLowerCase() === clean.toLowerCase());

  function select(emp: EmployeeOption) {
    onChange(emp);
    setText("");
    setOpen(false);
    setCreating(false);
    setError(null);
  }

  function createNew() {
    setError(null);
    startTransition(async () => {
      const res = await createEmployeeInlineAction(clean, newDept);
      if (res.ok) select(res.employee);
      else setError(res.error);
    });
  }

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
        <div className="flex items-center gap-2 text-sm">
          <UserCheck className="h-4 w-4 text-emerald-600" />
          <span className="font-medium text-slate-900">{value.name}</span>
          <span className="text-slate-500">· {value.departmentName}</span>
        </div>
        <button type="button" aria-label="Ganti karyawan" onClick={() => onChange(null)} className="rounded p-1 text-slate-500 hover:bg-emerald-100">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setCreating(false);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) => Math.min(h + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter" && open && options[highlight]) {
            e.preventDefault(); // jangan submit form
            select(options[highlight]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        role="combobox"
        aria-expanded={open}
        aria-controls="employee-autocomplete-list"
        aria-autocomplete="list"
        placeholder="Ketik nama karyawan..."
        className={`${inputClass} pl-9`}
      />
      {loading && <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-slate-400" />}

      {open && clean !== "" && (
        <div id="employee-autocomplete-list" className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          {options.map((o, i) => (
            <button
              type="button"
              key={o.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(o)}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${
                i === highlight ? "bg-slate-100" : "hover:bg-slate-50"
              }`}
            >
              <span className="font-medium text-slate-900">{o.name}</span>
              <span className="text-xs text-slate-500">{o.departmentName}</span>
            </button>
          ))}

          {!loading && options.length === 0 && !creating && (
            <p className="px-3 py-2 text-sm text-slate-500">Karyawan tidak ditemukan.</p>
          )}

          {!exact && !creating && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setCreating(true)}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50"
            >
              <Plus className="h-4 w-4" /> Tambah karyawan baru “{clean}”
            </button>
          )}

          {creating && (
            <div className="space-y-2 border-t border-slate-100 p-3">
              <p className="text-xs text-slate-500">Pilih departemen untuk “{clean}”</p>
              <select value={newDept} onChange={(e) => setNewDept(e.target.value)} className={inputClass}>
                <option value="">Pilih departemen</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {error && <p className="text-xs text-red-600">{error}</p>}
              <button type="button" disabled={!newDept || pending} onClick={createNew} className={`${btnPrimary} w-full`}>
                {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan karyawan baru
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
