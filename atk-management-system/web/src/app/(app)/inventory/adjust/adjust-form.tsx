"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, SlidersHorizontal } from "lucide-react";
import { ProductPicker } from "@/components/product-picker";
import { FieldError, btnPrimary, inputClass } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { ADJUST_REASONS, MOVEMENT_REASON_LABEL } from "@/lib/labels";
import type { PickerProduct } from "@/lib/picker-types";
import { adjustSchema, type AdjustValues } from "@/lib/schemas/inventory";
import { adjustStockAction } from "../actions";

const label = "text-sm font-medium text-slate-700";
const EMPTY: AdjustValues = { product_id: "", mode: "target", value: "", reason: "opname", notes: "" };

export function AdjustForm({ products, initialProductId }: { products: PickerProduct[]; initialProductId?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<AdjustValues>({
    resolver: zodResolver(adjustSchema),
    defaultValues: { ...EMPTY, product_id: products.find((p) => p.id === initialProductId)?.id ?? "" },
  });

  const productId = watch("product_id");
  const mode = watch("mode");
  const value = watch("value");
  const product = products.find((p) => p.id === productId);

  const n = /^-?\d+$/.test(value) ? Number(value) : null;
  const delta = product && n !== null ? (mode === "delta" ? n : n - product.current_stock) : null;
  const after = product && delta !== null ? product.current_stock + delta : null;

  const submit = handleSubmit((values) => {
    setServerError(null);
    setSuccess(null);
    const name = product?.name ?? "Produk";
    const baseUnit = product?.base_unit ?? "";

    startTransition(async () => {
      const res = await adjustStockAction(values);
      if (res.error) {
        setServerError(res.error);
        return;
      }
      setSuccess(`Stok ${name} disesuaikan menjadi ${formatNumber(res.stockAfter)} ${baseUnit}.`);
      reset(EMPTY);
      router.refresh();
    });
  });

  return (
    <form onSubmit={submit} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="product" className={label}>Produk</label>
        <ProductPicker
          id="product"
          products={products}
          value={productId}
          onChange={(id) => setValue("product_id", id, { shouldValidate: true })}
        />
        <FieldError message={errors.product_id?.message} />
      </div>

      <fieldset className="space-y-2">
        <legend className={label}>Cara penyesuaian</legend>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="radio" value="target" {...register("mode")} />
          Hasil hitung fisik (stok seharusnya)
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="radio" value="delta" {...register("mode")} />
          Selisih (+ menambah, − mengurangi)
        </label>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="value" className={label}>
            {mode === "target" ? "Stok hasil hitung" : "Selisih"} {product ? `(${product.base_unit})` : ""}
          </label>
          <input id="value" inputMode="numeric" {...register("value")} className={inputClass} />
          <FieldError message={errors.value?.message} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="reason" className={label}>Alasan</label>
          <select id="reason" {...register("reason")} className={inputClass}>
            {ADJUST_REASONS.map((r) => (
              <option key={r} value={r}>{MOVEMENT_REASON_LABEL[r]}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="notes" className={label}>Catatan (wajib)</label>
        <textarea id="notes" rows={2} {...register("notes")} className={inputClass} placeholder="Jelaskan penyebab selisih" />
        <FieldError message={errors.notes?.message} />
      </div>

      {product && delta !== null && delta !== 0 && after !== null && (
        <p className={`rounded-lg px-3 py-2 text-sm ${after < 0 ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-700"}`}>
          Stok {formatNumber(product.current_stock)} → <strong>{formatNumber(after)} {product.base_unit}</strong>{" "}
          ({delta > 0 ? "+" : ""}{formatNumber(delta)})
          {after < 0 && " — ditolak kecuali produk diizinkan bernilai negatif."}
        </p>
      )}

      {serverError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{serverError}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</p>}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          onClick={(e) => {
            if (!confirm("Simpan penyesuaian stok? Tindakan ini tercatat permanen di audit log.")) e.preventDefault();
          }}
          className={btnPrimary}
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SlidersHorizontal className="h-4 w-4" />}
          Simpan penyesuaian
        </button>
      </div>
    </form>
  );
}
