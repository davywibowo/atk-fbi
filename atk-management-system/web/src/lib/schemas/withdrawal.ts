import { z } from "zod";
import { UUID_RE } from "@/lib/query";

export const withdrawalItemSchema = z.object({
  product_id: z.string().regex(UUID_RE, "Pilih produk."),
  unit_id: z.string().regex(UUID_RE, "Pilih satuan."),
  quantity: z
    .string()
    .regex(/^\d+$/, "Jumlah harus berupa bilangan bulat.")
    .refine((v) => Number(v) >= 1 && Number(v) <= 1000000, "Jumlah antara 1 dan 1.000.000."),
});

export const withdrawalFormSchema = z.object({
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid."),
  employee_id: z.string().regex(UUID_RE, "Pilih atau tambahkan karyawan."),
  department_id: z.string().regex(UUID_RE, "Pilih departemen."),
  notes: z.string().trim().max(300, "Catatan maksimal 300 karakter."),
  items: z
    .array(withdrawalItemSchema)
    .min(1, "Tambahkan minimal satu produk.")
    .max(100, "Maksimal 100 baris produk."),
});
export type WithdrawalFormValues = z.infer<typeof withdrawalFormSchema>;

// Kunci idempotensi dibuat klien sekali per form: mencegah transaksi ganda saat submit ulang.
export const withdrawalInputSchema = withdrawalFormSchema.extend({
  idempotency_key: z.string().regex(UUID_RE, "Kunci transaksi tidak valid."),
});
