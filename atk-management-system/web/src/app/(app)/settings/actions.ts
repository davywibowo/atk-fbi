"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export async function saveSettingsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole(["super_admin"]);

  const parsed = z
    .string()
    .trim()
    .min(2, "Nama perusahaan minimal 2 karakter.")
    .max(100, "Nama perusahaan maksimal 100 karakter.")
    .safeParse(String(fd.get("companyName") ?? ""));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").update({ value: parsed.data }).eq("key", "company_name");
  if (error) return { error: friendlyError(error) };

  revalidatePath("/settings");
  return { success: "Pengaturan disimpan. Nama ini tampil di header laporan Excel." };
}
