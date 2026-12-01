import { z } from "zod";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Semua angka berupa string di form; dikonversi di server action.
export const unitSchema = z.object({
  unit_id: z.string().optional(),
  unit_name: z.string().trim().min(1, "Nama satuan wajib diisi.").max(30, "Nama satuan maksimal 30 karakter."),
  conversion_qty: z
    .string()
    .regex(/^\d+$/, "Konversi harus berupa bilangan bulat.")
    .refine((v) => Number(v) >= 1 && Number(v) <= 100000, "Konversi antara 1 dan 100.000."),
  price: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Harga tidak valid (angka, maksimal 2 desimal)."),
  is_base: z.boolean(),
  is_active: z.boolean(),
});

export const productSchema = z
  .object({
    sku: z.string().trim().min(1, "SKU wajib diisi.").max(50, "SKU maksimal 50 karakter."),
    name: z.string().trim().min(2, "Nama produk minimal 2 karakter.").max(150, "Nama produk maksimal 150 karakter."),
    category_id: z.string().refine((v) => v === "" || UUID.test(v), "Kategori tidak valid."),
    description: z.string().max(500, "Deskripsi maksimal 500 karakter."),
    min_stock: z.string().regex(/^\d+$/, "Stok minimum harus bilangan bulat."),
    status: z.enum(["active", "archived"]),
    allow_negative_stock: z.boolean(),
    units: z.array(unitSchema).min(1, "Minimal satu satuan."),
  })
  .superRefine((v, ctx) => {
    if (v.units.filter((u) => u.is_base).length !== 1) {
      ctx.addIssue({ code: "custom", path: ["units"], message: "Harus ada tepat satu satuan dasar." });
    }
    const names = v.units.map((u) => u.unit_name.trim().toLowerCase());
    if (new Set(names).size !== names.length) {
      ctx.addIssue({ code: "custom", path: ["units"], message: "Nama satuan tidak boleh sama." });
    }
  });

export type ProductFormValues = z.infer<typeof productSchema>;
