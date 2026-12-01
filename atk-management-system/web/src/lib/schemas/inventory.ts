import { z } from "zod";
import { ADJUST_REASONS, STOCK_IN_REASONS } from "@/lib/labels";
import { UUID_RE } from "@/lib/query";

export const stockInSchema = z.object({
  product_id: z.string().regex(UUID_RE, "Pilih produk."),
  unit_id: z.string().regex(UUID_RE, "Pilih satuan."),
  quantity: z
    .string()
    .regex(/^\d+$/, "Jumlah harus berupa bilangan bulat.")
    .refine((v) => Number(v) >= 1 && Number(v) <= 1000000, "Jumlah antara 1 dan 1.000.000."),
  reason: z.enum(STOCK_IN_REASONS),
  supplier: z.string().trim().max(100, "Nama supplier maksimal 100 karakter."),
  unit_cost: z.string().regex(/^(\d+(\.\d{1,2})?)?$/, "Harga tidak valid (angka, maksimal 2 desimal)."),
  notes: z.string().trim().max(300, "Catatan maksimal 300 karakter."),
});
export type StockInValues = z.infer<typeof stockInSchema>;

export const adjustSchema = z
  .object({
    product_id: z.string().regex(UUID_RE, "Pilih produk."),
    mode: z.enum(["delta", "target"]),
    value: z.string().regex(/^-?\d+$/, "Isi bilangan bulat."),
    reason: z.enum(ADJUST_REASONS),
    notes: z.string().trim().min(5, "Catatan wajib diisi (minimal 5 karakter).").max(300, "Catatan maksimal 300 karakter."),
  })
  .superRefine((v, ctx) => {
    const n = Number(v.value);
    if (!Number.isSafeInteger(n) || Math.abs(n) > 2000000000) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "Angka terlalu besar." });
    } else if (v.mode === "target" && n < 0) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "Stok hasil hitung fisik tidak boleh negatif." });
    } else if (v.mode === "delta" && n === 0) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "Selisih tidak boleh nol." });
    }
  });
export type AdjustValues = z.infer<typeof adjustSchema>;
