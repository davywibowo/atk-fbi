import { MasterList } from "@/components/master-list";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { saveCategoryAction, toggleCategoryAction } from "../master-data-actions";

export const metadata = { title: "Kategori — ATK Management System" };

export default async function CategoriesPage() {
  await requireRole(["super_admin", "admin_atk"]);
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id, name, is_active").order("name");

  return (
    <div className="space-y-6">
      <PageHeader title="Kategori" description="Kelompokkan produk ATK sesuai kebutuhan Anda." />
      <MasterList
        noun="Kategori"
        rows={data ?? []}
        saveAction={saveCategoryAction}
        toggleAction={toggleCategoryAction}
      />
    </div>
  );
}
