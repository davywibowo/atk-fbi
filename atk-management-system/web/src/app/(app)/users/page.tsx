import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { ROLE_LABEL, type RoleCode } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { AddUserButton, UserRowActions, type UserRow } from "./user-manager";

export const metadata = { title: "Pengguna — ATK Management System" };

export default async function UsersPage() {
  const me = await requireRole(["super_admin"]);
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email, role_code, is_active, created_at")
    .order("full_name");
  const users = (data ?? []) as (UserRow & { created_at: string })[];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengguna"
        description="Kelola akun dan peran. Hak akses diterapkan di server dan database, bukan hanya di tampilan."
        action={<AddUserButton />}
      />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {users.length === 0 ? (
          <EmptyState message="Belum ada pengguna." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Nama</th>
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium">Peran</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Dibuat</th>
                <th className="px-5 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {u.full_name || "-"} {u.id === me.id && <span className="text-xs font-normal text-slate-400">(Anda)</span>}
                  </td>
                  <td className="px-5 py-3 text-slate-600">{u.email}</td>
                  <td className="px-5 py-3">
                    <Badge tone={u.role_code === "super_admin" ? "orange" : u.role_code === "admin_atk" ? "green" : "slate"}>
                      {ROLE_LABEL[u.role_code as RoleCode]}
                    </Badge>
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={u.is_active ? "green" : "slate"}>{u.is_active ? "Aktif" : "Nonaktif"}</Badge>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-slate-600">{formatDate(u.created_at)}</td>
                  <td className="px-5 py-3">
                    <UserRowActions user={u} isSelf={u.id === me.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
