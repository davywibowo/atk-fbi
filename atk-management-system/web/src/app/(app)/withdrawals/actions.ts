"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { UUID_RE } from "@/lib/query";
import { withdrawalInputSchema } from "@/lib/schemas/withdrawal";
import { createClient } from "@/lib/supabase/server";

const MANAGE = ["super_admin", "admin_atk"] as const;

export type CreateWithdrawalResult = {
  error?: string;
  id?: string;
  transactionNo?: string;
  duplicate?: boolean;
};

export type EmployeeHistory = {
  total_spent: number;
  transaction_count: number;
  last_transaction_date: string | null;
  recent: {
    id: string;
    transaction_no: string;
    transaction_date: string;
    total_amount: number;
    items: { product_name: string; quantity: number; unit_name: string; unit_price: number; subtotal: number }[] | null;
  }[];
};

function refreshAll(id?: string) {
  revalidatePath("/withdrawals");
  if (id) revalidatePath(`/withdrawals/${id}`);
  revalidatePath("/inventory");
  revalidatePath("/inventory/movements");
  revalidatePath("/products");
  revalidatePath("/dashboard");
}

const todayWib = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

export async function createWithdrawalAction(input: unknown): Promise<CreateWithdrawalResult> {
  await requireRole([...MANAGE]);

  const parsed = withdrawalInputSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const v = parsed.data;

  if (v.transaction_date > todayWib()) return { error: "Tanggal transaksi tidak boleh di masa depan." };

  // Harga TIDAK dikirim dari klien: database mengambil harga resmi dan menyimpannya sebagai snapshot.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_create_withdrawal", {
    p_idempotency_key: v.idempotency_key,
    p_employee_id: v.employee_id,
    p_items: v.items.map((i) => ({ product_id: i.product_id, unit_id: i.unit_id, quantity: Number(i.quantity) })),
    p_transaction_date: v.transaction_date,
    p_department_id: v.department_id,
    p_notes: v.notes || null,
  });
  if (error) return { error: friendlyError(error) };

  const r = data as { transaction_id: string; transaction_no: string; duplicate: boolean };
  refreshAll(r.transaction_id);
  return { id: r.transaction_id, transactionNo: r.transaction_no, duplicate: r.duplicate };
}

export async function getEmployeeHistoryAction(
  employeeId: string
): Promise<{ history?: EmployeeHistory; error?: string }> {
  await requireRole([...MANAGE]);
  if (!UUID_RE.test(employeeId)) return { error: "Karyawan tidak valid." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_employee_history", { p_employee_id: employeeId, p_limit: 5 });
  if (error) return { error: "Riwayat karyawan tidak dapat dimuat." };
  return { history: data as EmployeeHistory };
}

// Pembatalan = reversal resmi (stok dikembalikan, jejak audit tetap ada). Khusus Super Admin.
export async function reverseWithdrawalAction(_p: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["super_admin"]);

  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_RE.test(id)) return { error: "Transaksi tidak valid." };
  if (reason.length < 5) return { error: "Alasan pembatalan wajib diisi (minimal 5 karakter)." };
  if (reason.length > 300) return { error: "Alasan pembatalan maksimal 300 karakter." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_reverse_transaction", { p_transaction_id: id, p_reason: reason });
  if (error) return { error: friendlyError(error) };

  refreshAll(id);
  return { success: "Transaksi dibatalkan dan stok dikembalikan." };
}
