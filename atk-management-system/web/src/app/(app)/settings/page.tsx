import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getCompanyName } from "@/lib/settings";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Pengaturan — ATK Management System" };

export default async function SettingsPage() {
  await requireRole(["super_admin"]);
  const companyName = await getCompanyName();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title="Pengaturan" description="Pengaturan umum aplikasi." />
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <SettingsForm companyName={companyName} />
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Backup &amp; pemulihan</h2>
        <p>
          Backup otomatis dikelola di Supabase (Project → Database → Backups). Prosedur lengkap, jadwal uji pemulihan,
          dan skrip arsip tersedia di dokumen <code className="rounded bg-slate-100 px-1">docs/BACKUP_RECOVERY.md</code>.
        </p>
      </section>
    </div>
  );
}
