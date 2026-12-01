import "server-only";
import { UUID_RE } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export type TransactionLine = {
  id: string;
  line_no: number;
  product_sku: string;
  product_name: string;
  unit_name: string;
  conversion_qty: number;
  quantity: number;
  quantity_base: number;
  unit_price: number | string;
  subtotal: number | string;
};

export type TransactionDetail = {
  id: string;
  transaction_no: string;
  transaction_date: string;
  employee_name: string;
  department_name: string;
  total_amount: number | string;
  notes: string | null;
  status: "completed" | "reversed";
  created_at: string;
  reversed_at: string | null;
  reversal_reason: string | null;
  creatorName: string;
  reverserName: string;
  lines: TransactionLine[];
};

// Dipakai bersama oleh /withdrawals/[id] (pengelola) dan /history/[id] (semua peran)
export async function getTransactionDetail(id: string): Promise<TransactionDetail | null> {
  if (!UUID_RE.test(id)) return null;

  const supabase = await createClient();
  const { data: tx } = await supabase
    .from("transactions")
    .select(
      "*, transaction_details(*), creator:profiles!transactions_created_by_fkey(full_name), reverser:profiles!transactions_reversed_by_fkey(full_name)"
    )
    .eq("id", id)
    .maybeSingle();
  if (!tx) return null;

  return {
    ...tx,
    creatorName: first<{ full_name: string }>(tx.creator)?.full_name ?? "",
    reverserName: first<{ full_name: string }>(tx.reverser)?.full_name ?? "",
    lines: ([...(tx.transaction_details ?? [])] as TransactionLine[]).sort((a, b) => a.line_no - b.line_no),
  } as TransactionDetail;
}
