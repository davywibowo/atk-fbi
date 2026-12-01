"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { requireRole, type SessionProfile } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { UUID_RE } from "@/lib/query";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const roleSchema = z.enum(["super_admin", "admin_atk", "viewer"], { message: "Peran tidak valid." });
const nameSchema = z.string().trim().min(2, "Nama minimal 2 karakter.").max(100, "Nama maksimal 100 karakter.");
const passwordSchema = z.string().min(8, "Kata sandi minimal 8 karakter.").max(72, "Kata sandi maksimal 72 karakter.");

// Aksi yang dilakukan lewat service role tidak punya auth.uid(), jadi dicatat manual atas nama pelaku.
async function auditAs(actor: SessionProfile, action: string, entityId: string, details: Record<string, unknown>) {
  await createAdminClient().from("audit_logs").insert({
    user_id: actor.id,
    user_email: actor.email,
    action,
    entity_type: "profiles",
    entity_id: entityId,
    details,
  });
}

export async function createUserAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireRole(["super_admin"]);

  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email("Format email tidak valid."),
      fullName: nameSchema,
      role: roleSchema,
      password: passwordSchema,
    })
    .safeParse({
      email: String(fd.get("email") ?? ""),
      fullName: String(fd.get("fullName") ?? ""),
      role: String(fd.get("role") ?? ""),
      password: String(fd.get("password") ?? ""),
    });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const v = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: v.email,
    password: v.password,
    email_confirm: true,
    user_metadata: { full_name: v.fullName },
  });
  if (error || !data.user) {
    return { error: /already|registered|exists/i.test(error?.message ?? "") ? "Email sudah terdaftar." : "Pengguna gagal dibuat. Silakan coba lagi." };
  }

  // Peran diatur oleh Super Admin yang sedang login → trigger audit mencatat pelakunya
  const supabase = await createClient();
  const { error: roleErr } = await supabase
    .from("profiles")
    .update({ role_code: v.role, full_name: v.fullName })
    .eq("id", data.user.id);

  await auditAs(actor, "user.create", data.user.id, { email: v.email, role: v.role });
  revalidatePath("/users");

  if (roleErr) return { error: "Pengguna dibuat, tetapi peran belum dapat diatur. Ubah peran dari daftar pengguna." };
  return { success: "Pengguna berhasil dibuat." };
}

export async function updateUserAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireRole(["super_admin"]);

  const id = String(fd.get("id") ?? "");
  if (!UUID_RE.test(id)) return { error: "Pengguna tidak valid." };

  const parsed = z
    .object({ fullName: nameSchema, role: roleSchema, active: z.enum(["true", "false"]) })
    .safeParse({
      fullName: String(fd.get("fullName") ?? ""),
      role: String(fd.get("role") ?? ""),
      active: String(fd.get("active") ?? ""),
    });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const v = parsed.data;
  const active = v.active === "true";

  if (id === actor.id && (v.role !== actor.role || !active)) {
    return { error: "Anda tidak dapat mengubah peran atau menonaktifkan akun Anda sendiri." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: v.fullName, role_code: v.role, is_active: active })
    .eq("id", id);
  if (error) return { error: friendlyError(error) }; // mis. "Minimal harus ada satu Super Admin aktif."

  // Akun nonaktif juga diblokir di layanan Auth (sesi baru tidak dapat dibuat)
  const { error: banErr } = await createAdminClient().auth.admin.updateUserById(id, {
    ban_duration: active ? "none" : "876000h",
  });

  revalidatePath("/users");
  if (banErr) return { success: "Perubahan disimpan. Pemblokiran login belum dapat diperbarui, namun akses data sudah dicabut." };
  return { success: "Pengguna diperbarui." };
}

export async function resetPasswordAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireRole(["super_admin"]);

  const id = String(fd.get("id") ?? "");
  if (!UUID_RE.test(id)) return { error: "Pengguna tidak valid." };
  const parsed = passwordSchema.safeParse(String(fd.get("password") ?? ""));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const { error } = await createAdminClient().auth.admin.updateUserById(id, { password: parsed.data });
  if (error) return { error: "Kata sandi gagal diubah. Silakan coba lagi." };

  await auditAs(actor, "user.reset_password", id, {});
  return { success: "Kata sandi berhasil diatur ulang. Sampaikan kata sandi baru kepada pengguna." };
}
