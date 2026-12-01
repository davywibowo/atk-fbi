"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; success?: string };

const nameSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama minimal 2 karakter.")
    .max(100, "Nama maksimal 100 karakter."),
});

export async function updateNameAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const profile = await requireProfile();

  const parsed = nameSchema.safeParse({ fullName: String(formData.get("fullName") ?? "") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName })
    .eq("id", profile.id);

  if (error) return { error: "Gagal menyimpan profil. Silakan coba lagi." };

  revalidatePath("/", "layout");
  return { success: "Profil berhasil diperbarui." };
}

const passwordSchema = z
  .object({
    password: z.string().min(8, "Kata sandi baru minimal 8 karakter."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Konfirmasi kata sandi tidak sama.",
    path: ["confirm"],
  });

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireProfile();

  const parsed = passwordSchema.safeParse({
    password: String(formData.get("password") ?? ""),
    confirm: String(formData.get("confirm") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (error) {
    return {
      error:
        "Gagal mengubah kata sandi. Jika masalah berlanjut, keluar lalu masuk kembali sebelum mencoba lagi.",
    };
  }
  return { success: "Kata sandi berhasil diubah." };
}
