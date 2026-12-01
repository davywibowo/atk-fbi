import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, btnSecondary } from "@/components/ui";
import { TransactionView } from "@/components/transaction-view";
import { requireRole } from "@/lib/auth";
import { getTransactionDetail } from "@/lib/transactions";
import { ReverseForm } from "./reverse-form";

export const metadata = { title: "Detail Pengambilan — ATK Management System" };

export default async function WithdrawalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireRole(["super_admin", "admin_atk"]);
  const { id } = await params;

  const tx = await getTransactionDetail(id);
  if (!tx) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={tx.transaction_no}
        description={`Pengambilan oleh ${tx.employee_name}`}
        action={
          <div className="flex gap-2">
            <Link href="/withdrawals" className={btnSecondary}>Daftar</Link>
            <Link href="/withdrawals/create" className={btnSecondary}>Catat Baru</Link>
          </div>
        }
      />
      <TransactionView tx={tx} />
      {profile.role === "super_admin" && tx.status === "completed" && (
        <ReverseForm id={tx.id} transactionNo={tx.transaction_no} />
      )}
    </div>
  );
}
