"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { UUID_RE } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

type Table = "categories" | "departments";
const MANAGE = ["super_admin", "admin_atk"] as const;

const nameSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(80, "Nama maksimal 80 karakter."),
});

async function save(table: Table, noun: string, formData: FormData): Promise<ActionState> {
  await requireRole([...MANAGE]);

  const parsed = nameSchema.safeParse({
    id: String(formData.get("id") ?? ""),
    name: String(formData.get("name") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const { id, name } = parsed.data;
  if (id && !UUID_RE.test(id)) return { error: "Data tidak valid." };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from(table).update({ name }).eq("id", id)
    : await supabase.from(table).insert({ name });

  if (error) {
    return { error: error.code === "23505" ? `${noun} dengan nama tersebut sudah ada.` : friendlyError(error) };
  }
  revalidatePath(`/${table}`);
  return { success: `${noun} berhasil disimpan.` };
}

async function toggle(table: Table, formData: FormData): Promise<ActionState> {
  await requireRole([...MANAGE]);

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) return { error: "Data tidak valid." };
  const active = formData.get("active") === "true";

  const supabase = await createClient();
  const { error } = await supabase.from(table).update({ is_active: active }).eq("id", id);
  if (error) return { error: friendlyError(error) };

  revalidatePath(`/${table}`);
  return { success: "Status diperbarui." };
}

export async function saveCategoryAction(_p: ActionState, fd: FormData) {
  return save("categories", "Kategori", fd);
}
export async function toggleCategoryAction(_p: ActionState, fd: FormData) {
  return toggle("categories", fd);
}
export async function saveDepartmentAction(_p: ActionState, fd: FormData) {
  return save("departments", "Departemen", fd);
}
export async function toggleDepartmentAction(_p: ActionState, fd: FormData) {
  return toggle("departments", fd);
}
