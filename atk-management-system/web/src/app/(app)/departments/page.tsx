import { MasterList } from "@/components/master-list";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { saveDepartmentAction, toggleDepartmentAction } from "../master-data-actions";

export const metadata = { title: "Departemen — ATK Management System" };

export default async function DepartmentsPage() {
  await requireRole(["super_admin", "admin_atk"]);
  const supabase = await createClient();
  const { data } = await supabase.from("departments").select("id, name, is_active").order("name");

  return (
    <div className="space-y-6">
      <PageHeader title="Departemen" description="Kelola departemen tempat karyawan bernaung." />
      <MasterList
        noun="Departemen"
        rows={data ?? []}
        saveAction={saveDepartmentAction}
        toggleAction={toggleDepartmentAction}
      />
    </div>
  );
}
