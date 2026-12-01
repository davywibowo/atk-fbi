"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { FieldError, btnPrimary, btnSecondary, inputClass } from "@/components/ui";
import { productSchema, type ProductFormValues } from "@/lib/schemas/product";
import { createProductAction, updateProductAction } from "./actions";

type Props = {
  mode: "create" | "edit";
  productId?: string;
  defaultValues: ProductFormValues;
  categories: { id: string; name: string }[];
  readOnly?: boolean;
  isSuperAdmin?: boolean;
};

const label = "text-sm font-medium text-slate-700";

export function ProductForm({ mode, productId, defaultValues, categories, readOnly = false, isSuperAdmin = false }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<ProductFormValues>({ resolver: zodResolver(productSchema), defaultValues });
  const { fields, append, remove } = useFieldArray({ control, name: "units" });

  const units = watch("units");
  const baseName = units.find((u) => u.is_base)?.unit_name || "satuan dasar";

  const submit = handleSubmit((values) => {
    setServerError(null);
    setSaved(false);

    if (
      mode === "edit" &&
      defaultValues.status === "active" &&
      values.status === "archived" &&
      !confirm("Arsipkan produk ini? Produk tidak akan muncul di form pengambilan, riwayat tetap tersimpan.")
    ) {
      return;
    }

    startTransition(async () => {
      const res =
        mode === "create" ? await createProductAction(values) : await updateProductAction(productId!, values);
      if (res.error) {
        setServerError(res.error);
        return;
      }
      if (mode === "create") {
        router.push(`/products/${res.id}`);
      } else {
        setSaved(true);
        router.refresh();
      }
    });
  });

  const unitsError = errors.units?.root?.message ?? errors.units?.message;

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <fieldset disabled={readOnly} className="space-y-6">
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Informasi produk</h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="sku" className={label}>Kode / SKU</label>
              <input
                id="sku"
                {...register("sku")}
                readOnly={mode === "edit"}
                className={`${inputClass} ${mode === "edit" ? "bg-slate-100 text-slate-500" : ""}`}
                placeholder="ATK-009"
              />
              <FieldError message={errors.sku?.message} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="name" className={label}>Nama produk</label>
              <input id="name" {...register("name")} className={inputClass} placeholder="Pulpen Standard" />
              <FieldError message={errors.name?.message} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="category_id" className={label}>Kategori</label>
              <select id="category_id" {...register("category_id")} className={inputClass}>
                <option value="">Tanpa kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <FieldError message={errors.category_id?.message} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="min_stock" className={label}>
                Stok minimum <span className="font-normal text-slate-400">({baseName})</span>
              </label>
              <input id="min_stock" inputMode="numeric" {...register("min_stock")} className={inputClass} />
              <FieldError message={errors.min_stock?.message} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="description" className={label}>Deskripsi <span className="font-normal text-slate-400">(opsional)</span></label>
            <textarea id="description" rows={2} {...register("description")} className={inputClass} />
            <FieldError message={errors.description?.message} />
          </div>

          {mode === "edit" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="status" className={label}>Status</label>
                <select id="status" {...register("status")} className={inputClass}>
                  <option value="active">Aktif</option>
                  <option value="archived">Diarsipkan</option>
                </select>
              </div>
              {isSuperAdmin && (
                <label className="flex items-start gap-2 pt-6 text-sm text-slate-700">
                  <input type="checkbox" {...register("allow_negative_stock")} className="mt-0.5" />
                  <span>
                    Izinkan stok negatif
                    <span className="block text-xs text-slate-500">Hanya Super Admin. Gunakan dengan hati-hati.</span>
                  </span>
                </label>
              )}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Satuan &amp; harga</h2>
            <p className="text-xs text-slate-500">
              Stok disimpan dalam satuan dasar. Contoh: dasar Pcs, alternatif Pack dengan konversi 12 (1 Pack = 12 Pcs).
              Mengubah harga tidak mengubah transaksi lama.
            </p>
          </div>

          <div className="space-y-3">
            {fields.map((f, i) => {
              const isBase = f.is_base;
              const rowErr = errors.units?.[i];
              return (
                <div key={f.id} className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-2 text-xs font-medium uppercase text-slate-500">
                    {isBase ? "Satuan dasar" : "Satuan alternatif"}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-[1fr_8rem_1fr_auto]">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-600">Nama satuan</label>
                      <input {...register(`units.${i}.unit_name`)} className={inputClass} placeholder={isBase ? "Pcs" : "Pack"} />
                      <FieldError message={rowErr?.unit_name?.message} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-600">Isi (satuan dasar)</label>
                      <input
                        inputMode="numeric"
                        {...register(`units.${i}.conversion_qty`)}
                        readOnly={isBase}
                        className={`${inputClass} ${isBase ? "bg-slate-100 text-slate-500" : ""}`}
                      />
                      <FieldError message={rowErr?.conversion_qty?.message} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-600">Harga per satuan (Rp)</label>
                      <input inputMode="decimal" {...register(`units.${i}.price`)} className={inputClass} />
                      <FieldError message={rowErr?.price?.message} />
                    </div>
                    <div className="flex items-end gap-3 pb-2">
                      {!isBase && f.unit_id && (
                        <label className="flex items-center gap-1.5 text-sm text-slate-700">
                          <input type="checkbox" {...register(`units.${i}.is_active`)} /> Aktif
                        </label>
                      )}
                      {!isBase && !f.unit_id && (
                        <button
                          type="button"
                          onClick={() => remove(i)}
                          aria-label="Hapus satuan"
                          className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  {!isBase && (
                    <p className="mt-2 text-xs text-slate-500">
                      1 {units[i]?.unit_name || "satuan"} = {units[i]?.conversion_qty || "?"} {baseName}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <FieldError message={unitsError} />

          <button
            type="button"
            onClick={() =>
              append({ unit_name: "", conversion_qty: "2", price: "0", is_base: false, is_active: true })
            }
            className={btnSecondary}
          >
            <Plus className="h-4 w-4" /> Tambah satuan alternatif
          </button>
        </section>
      </fieldset>

      {serverError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{serverError}</p>
      )}
      {saved && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Perubahan berhasil disimpan.
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Link href="/products" className={btnSecondary}>
          {readOnly ? "Kembali" : "Batal"}
        </Link>
        {!readOnly && (
          <button type="submit" disabled={pending} className={btnPrimary}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "create" ? "Simpan produk" : "Simpan perubahan"}
          </button>
        )}
      </div>
    </form>
  );
}
