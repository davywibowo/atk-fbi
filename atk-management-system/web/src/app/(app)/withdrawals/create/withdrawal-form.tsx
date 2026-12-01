"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, Save, Search, Trash2 } from "lucide-react";
import { EmployeeAutocomplete } from "@/components/employee-autocomplete";
import { FieldError, btnPrimary, btnSecondary, inputClass } from "@/components/ui";
import type { EmployeeOption } from "../../employees/actions";
import { formatIDR, formatNumber } from "@/lib/format";
import type { PickerProduct } from "@/lib/picker-types";
import { withdrawalFormSchema, type WithdrawalFormValues } from "@/lib/schemas/withdrawal";
import { uuid } from "@/lib/uuid";
import { createWithdrawalAction, getEmployeeHistoryAction, type EmployeeHistory } from "../actions";
import { EmployeeHistoryPanel } from "./employee-history-panel";

const label = "text-sm font-medium text-slate-700";
const todayWib = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const EMPTY_ITEM = { product_id: "", unit_id: "", quantity: "1" };

export function WithdrawalForm({
  products,
  departments,
}: {
  products: PickerProduct[];
  departments: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const [employee, setEmployee] = useState<EmployeeOption | null>(null);
  const [history, setHistory] = useState<EmployeeHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyReq = useRef(0);

  // Satu kunci per form: submit ulang (klik ganda / jaringan putus) tidak membuat transaksi ganda
  const [idempotencyKey] = useState(() => uuid());
  const [filter, setFilter] = useState("");

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<WithdrawalFormValues>({
    resolver: zodResolver(withdrawalFormSchema),
    defaultValues: {
      transaction_date: todayWib(),
      employee_id: "",
      department_id: "",
      notes: "",
      items: [EMPTY_ITEM],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const items = watch("items");

  function onEmployeeChange(emp: EmployeeOption | null) {
    setEmployee(emp);
    setValue("employee_id", emp?.id ?? "", { shouldValidate: true });
    setHistory(null);
    setHistoryError(null);
    if (!emp) return;

    setValue("department_id", emp.departmentId, { shouldValidate: true }); // departemen otomatis terisi

    const req = ++historyReq.current;
    setHistoryLoading(true);
    getEmployeeHistoryAction(emp.id)
      .then((res) => {
        if (req !== historyReq.current) return;
        if (res.error) setHistoryError(res.error);
        else setHistory(res.history ?? null);
      })
      .catch(() => req === historyReq.current && setHistoryError("Riwayat karyawan tidak dapat dimuat."))
      .finally(() => req === historyReq.current && setHistoryLoading(false));
  }

  // Pratinjau (angka resmi dihitung database saat simpan)
  const lines = items.map((row) => {
    const p = products.find((x) => x.id === row.product_id);
    const u = p?.units.find((x) => x.id === row.unit_id);
    const qty = /^\d+$/.test(row.quantity) ? Number(row.quantity) : 0;
    return { p, u, qty, base: u ? qty * u.conversion_qty : 0, subtotal: u ? qty * u.price : 0 };
  });
  const total = lines.reduce((s, l) => s + l.subtotal, 0);
  const usedByProduct = new Map<string, number>();
  lines.forEach((l) => l.p && usedByProduct.set(l.p.id, (usedByProduct.get(l.p.id) ?? 0) + l.base));

  const f = filter.trim().toLowerCase();
  const optionsFor = (selectedId: string) =>
    products.filter(
      (p) => p.id === selectedId || !f || p.name.toLowerCase().includes(f) || p.sku.toLowerCase().includes(f)
    );

  const submit = handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const res = await createWithdrawalAction({ ...values, idempotency_key: idempotencyKey });
      if (res.error) {
        setServerError(res.error); // kunci tetap sama: aman dicoba ulang
        return;
      }
      router.push(`/withdrawals/${res.id}`);
    });
  });

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">Data pengambilan</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="transaction_date" className={label}>Tanggal</label>
            <input id="transaction_date" type="date" max={todayWib()} {...register("transaction_date")} className={inputClass} />
            <FieldError message={errors.transaction_date?.message} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="department_id" className={label}>Departemen</label>
            <select id="department_id" {...register("department_id")} className={inputClass}>
              <option value="">Pilih departemen</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <FieldError message={errors.department_id?.message} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className={label}>Nama karyawan</label>
          <EmployeeAutocomplete value={employee} onChange={onEmployeeChange} departments={departments} />
          <FieldError message={errors.employee_id?.message} />
        </div>

        {employee && <EmployeeHistoryPanel loading={historyLoading} error={historyError} history={history} />}
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Barang yang diambil</h2>
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Saring daftar produk..."
              aria-label="Saring daftar produk"
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>

        <div className="space-y-3">
          {fields.map((field, i) => {
            const l = lines[i];
            const rowErr = errors.items?.[i];
            const over = l?.p ? (usedByProduct.get(l.p.id) ?? 0) > l.p.current_stock : false;
            return (
              <div key={field.id} className="rounded-lg border border-slate-200 p-3">
                <div className="grid gap-3 sm:grid-cols-[1fr_9rem_6rem]">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-600">Produk</label>
                    <select
                      {...register(`items.${i}.product_id`, {
                        onChange: (e) =>
                          setValue(
                            `items.${i}.unit_id`,
                            products.find((p) => p.id === e.target.value)?.units[0]?.id ?? "",
                            { shouldValidate: true }
                          ),
                      })}
                      className={inputClass}
                    >
                      <option value="">Pilih produk</option>
                      {optionsFor(items[i]?.product_id).map((p) => (
                        <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                      ))}
                    </select>
                    <FieldError message={rowErr?.product_id?.message} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-600">Satuan</label>
                    <select {...register(`items.${i}.unit_id`)} disabled={!l?.p} className={inputClass}>
                      {(l?.p?.units ?? []).map((u) => (
                        <option key={u.id} value={u.id}>{u.unit_name}</option>
                      ))}
                    </select>
                    <FieldError message={rowErr?.unit_id?.message} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-600">Jumlah</label>
                    <input inputMode="numeric" {...register(`items.${i}.quantity`)} className={inputClass} />
                    <FieldError message={rowErr?.quantity?.message} />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="text-slate-600">
                    {l?.u ? (
                      <>
                        Harga: <span className="font-medium text-slate-900">{formatIDR(l.u.price)}</span> / {l.u.unit_name}
                        {l.u.conversion_qty > 1 && (
                          <span className="text-xs text-slate-500"> (= {formatNumber(l.base)} {l.p?.base_unit})</span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-400">Pilih produk untuk melihat harga</span>
                    )}
                    {over && l?.p && (
                      <span className="ml-2 text-xs font-medium text-red-600">
                        Stok tidak cukup (tersedia {formatNumber(l.p.current_stock)} {l.p.base_unit})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-slate-900">{formatIDR(l?.subtotal ?? 0)}</span>
                    {fields.length > 1 && (
                      <button
                        type="button"
                        onClick={() => remove(i)}
                        aria-label="Hapus baris"
                        className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <FieldError message={errors.items?.root?.message ?? errors.items?.message} />

        <button type="button" onClick={() => append(EMPTY_ITEM)} className={btnSecondary}>
          <Plus className="h-4 w-4" /> Tambah produk
        </button>

        <div className="flex items-center justify-between rounded-lg bg-slate-900 px-4 py-3 text-white">
          <span className="text-sm">Total transaksi</span>
          <span className="text-lg font-semibold">{formatIDR(total)}</span>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="notes" className={label}>Catatan tambahan <span className="font-normal text-slate-400">(opsional)</span></label>
          <textarea id="notes" rows={2} {...register("notes")} className={inputClass} />
          <FieldError message={errors.notes?.message} />
        </div>
      </section>

      {serverError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{serverError}</p>
      )}

      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Simpan pengambilan
        </button>
      </div>
    </form>
  );
}
