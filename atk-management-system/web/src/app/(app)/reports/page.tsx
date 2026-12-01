import Link from "next/link";
import { BarChart3, Boxes, Building2, PackageCheck, PackagePlus, Repeat, Users } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { REPORT_META, REPORT_TYPES, type ReportType } from "@/lib/reports";

export const metadata = { title: "Laporan — ATK Management System" };

const ICONS: Record<ReportType, React.ReactNode> = {
  monthly: <BarChart3 className="h-5 w-5" />,
  departments: <Building2 className="h-5 w-5" />,
  employees: <Users className="h-5 w-5" />,
  products: <PackageCheck className="h-5 w-5" />,
  incoming: <PackagePlus className="h-5 w-5" />,
  inventory: <Boxes className="h-5 w-5" />,
  movements: <Repeat className="h-5 w-5" />,
};

export default async function ReportsPage() {
  const profile = await requireProfile();
  const canExport = profile.role === "super_admin" || profile.role === "admin_atk";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan"
        description={canExport ? "Pilih laporan, atur filter, lalu ekspor ke Excel." : "Pilih laporan untuk dilihat. Ekspor Excel hanya untuk Admin."}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {REPORT_TYPES.map((t) => (
          <Link
            key={t}
            href={`/reports/${t}`}
            className="group rounded-xl border border-slate-200 bg-white p-5 transition hover:border-emerald-500 hover:shadow-sm"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700 group-hover:bg-emerald-50 group-hover:text-emerald-700">
              {ICONS[t]}
            </div>
            <h2 className="text-sm font-semibold text-slate-900">{REPORT_META[t].title}</h2>
            <p className="mt-1 text-sm text-slate-500">{REPORT_META[t].description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
