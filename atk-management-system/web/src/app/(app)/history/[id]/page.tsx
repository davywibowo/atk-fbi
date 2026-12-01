import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, btnSecondary } from "@/components/ui";
import { TransactionView } from "@/components/transaction-view";
import { requireProfile } from "@/lib/auth";
import { getTransactionDetail } from "@/lib/transactions";

export const metadata = { title: "Detail Transaksi — ATK Management System" };

export default async function HistoryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireProfile();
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
            <Link href="/history" className={btnSecondary}>Kembali ke Riwayat</Link>
            {profile.role === "super_admin" && tx.status === "completed" && (
              <Link href={`/withdrawals/${tx.id}`} className={btnSecondary}>Kelola / Batalkan</Link>
            )}
          </div>
        }
      />
      <TransactionView tx={tx} />
    </div>
  );
}
