"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, PackagePlus } from "lucide-react";
import { ProductPicker } from "@/components/product-picker";
import { FieldError, btnPrimary, inputClass } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { MOVEMENT_REASON_LABEL, STOCK_IN_REASONS } from "@/lib/labels";
import type { PickerProduct } from "@/lib/picker-types";
import { stockInSchema, type StockInValues } from "@/lib/schemas/inventory";
import { recordStockInAction } from "../actions";

const label = "text-sm font-medium text-slate-700";
const EMPTY: StockInValues = {
  product_id: "",
  unit_id: "",
  quantity: "1",
  reason: "pembelian",
  supplier: "",
  unit_cost: "",
  notes: "",
};

export function IncomingForm({ products, initialProductId }: { products: PickerProduct[]; initialProductId?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const initial = products.find((p) => p.id === initialProductId);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<StockInValues>({
    resolver: zodResolver(stockInSchema),
    defaultValues: { ...EMPTY, product_id: initial?.id ?? "", unit_id: initial?.units[0]?.id ?? "" },
  });

  const productId = watch("product_id");
  const unitId = watch("unit_id");
  const qty = watch("quantity");
  const product = products.find((p) => p.id === productId);
  const unit = product?.units.find((u) => u.id === unitId);
  const addBase = unit && /^\d+$/.test(qty) ? Number(qty) * unit.conversion_qty : 0;

  function pickProduct(id: string) {
    const p = products.find((x) => x.id === id);
    setValue("product_id", id, { shouldValidate: true });
    setValue("unit_id", p?.units[0]?.id ?? "", { shouldValidate: true });
  }

  const submit = handleSubmit((values) => {
    setServerError(null);
    setSuccess(null);
    const name = product?.name ?? "Produk";
    const baseUnit = product?.base_unit ?? "";

    startTransition(async () => {
      const res = await recordStockInAction(values);
      if (res.error) {
        setServerError(res.error);
        return;
      }
      setSuccess(
        `Stok ${name} bertambah ${formatNumber(addBase)} ${baseUnit}. Stok sekarang ${formatNumber(res.stockAfter)} ${baseUnit}.`
      );
      reset(EMPTY);
      router.refresh();
    });
  });

  return (
    <form onSubmit={submit} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="product" className={label}>Produk</label>
        <ProductPicker id="product" products={products} value={productId} onChange={pickProduct} />
        <FieldError message={errors.product_id?.message} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="unit_id" className={label}>Satuan</label>
          <select id="unit_id" {...register("unit_id")} className={inputClass} disabled={!product}>
            {(product?.units ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.unit_name}
                {u.conversion_qty > 1 ? ` (isi ${u.conversion_qty} ${product?.base_unit})` : ""}
              </option>
            ))}
          </select>
          <FieldError message={errors.unit_id?.message} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="quantity" className={label}>Jumlah</label>
          <input id="quantity" inputMode="numeric" {...register("quantity")} className={inputClass} />
          <FieldError message={errors.quantity?.message} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="reason" className={label}>Jenis stok masuk</label>
          <select id="reason" {...register("reason")} className={inputClass}>
            {STOCK_IN_REASONS.map((r) => (
              <option key={r} value={r}>{MOVEMENT_REASON_LABEL[r]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="supplier" className={label}>Supplier <span className="font-normal text-slate-400">(opsional)</span></label>
          <input id="supplier" {...register("supplier")} className={inputClass} />
          <FieldError message={errors.supplier?.message} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="unit_cost" className={label}>
            Harga beli per {unit?.unit_name ?? "satuan"} (Rp) <span className="font-normal text-slate-400">(opsional)</span>
          </label>
          <input id="unit_cost" inputMode="decimal" {...register("unit_cost")} className={inputClass} />
          <FieldError message={errors.unit_cost?.message} />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="notes" className={label}>Catatan <span className="font-normal text-slate-400">(opsional)</span></label>
        <textarea id="notes" rows={2} {...register("notes")} className={inputClass} />
        <FieldError message={errors.notes?.message} />
      </div>

      {product && unit && addBase > 0 && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          Stok bertambah <strong>{formatNumber(addBase)} {product.base_unit}</strong> → perkiraan stok{" "}
          <strong>{formatNumber(product.current_stock + addBase)} {product.base_unit}</strong>
        </p>
      )}

      {serverError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{serverError}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</p>}

      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackagePlus className="h-4 w-4" />}
          Simpan stok masuk
        </button>
      </div>
    </form>
  );
}
