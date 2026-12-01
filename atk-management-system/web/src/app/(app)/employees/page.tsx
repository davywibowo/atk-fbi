import { Search } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { Badge, EmptyState, PageHeader, btnSecondary, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { PAGE_SIZE, UUID_RE, parsePage, sanitizeSearch } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { AddEmployeeButton, EmployeeRowActions, type EmployeeRow } from "./employee-form";

export const metadata = { title: "Karyawan — ATK Management System" };

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; dept?: string; status?: string; page?: string }>;
}) {
  await requireRole(["super_admin", "admin_atk"]);
  const sp = await searchParams;

  const q = sanitizeSearch(sp.q);
  const page = parsePage(sp.page);
  const dept = UUID_RE.test(sp.dept ?? "") ? (sp.dept as string) : "";
  const status = sp.status === "inactive" || sp.status === "all" ? sp.status : "active";

  const supabase = await createClient();
  let query = supabase
    .from("employees")
    .select("id, employee_code, full_name, department_id, status, departments(name)", { count: "exact" })
    .order("full_name")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (q) query = query.ilike("name_normalized", `%${q.toLowerCase()}%`);
  if (dept) query = query.eq("department_id", dept);
  if (status !== "all") query = query.eq("status", status);

  const [{ data: employees, count }, { data: departments }] = await Promise.all([
    query,
    supabase.from("departments").select("id, name").eq("is_active", true).order("name"),
  ]);

  const depts = departments ?? [];
  const params: Record<string, string> = {};
  if (q) params.q = q;
  if (dept) params.dept = dept;
  if (status !== "active") params.status = status;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Karyawan"
        description="Karyawan yang sudah memiliki transaksi tidak dihapus, hanya dinonaktifkan."
        action={<AddEmployeeButton departments={depts} />}
      />

      <form method="get" className="grid gap-3 sm:grid-cols-[1fr_12rem_10rem_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input name="q" defaultValue={q} placeholder="Cari nama karyawan..." className={`${inputClass} pl-9`} />
        </div>
        <select name="dept" defaultValue={dept} className={inputClass}>
          <option value="">Semua departemen</option>
          {depts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status} className={inputClass}>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
          <option value="all">Semua status</option>
        </select>
        <button type="submit" className={btnSecondary}>
          Terapkan
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {!employees || employees.length === 0 ? (
          <EmptyState message="Tidak ada karyawan yang cocok dengan filter." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">ID</th>
                <th className="px-5 py-3 font-medium">Nama</th>
                <th className="px-5 py-3 font-medium">Departemen</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((e) => {
                const d = Array.isArray(e.departments) ? e.departments[0] : e.departments;
                return (
                  <tr key={e.id}>
                    <td className="px-5 py-3 text-slate-500">{e.employee_code ?? "-"}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{e.full_name}</td>
                    <td className="px-5 py-3 text-slate-700">{d?.name ?? "-"}</td>
                    <td className="px-5 py-3">
                      <Badge tone={e.status === "active" ? "green" : "slate"}>
                        {e.status === "active" ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <EmployeeRowActions employee={e as EmployeeRow} departments={depts} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} basePath="/employees" params={params} />
    </div>
  );
}
