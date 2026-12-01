"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { UUID_RE, sanitizeSearch } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const MANAGE = ["super_admin", "admin_atk"] as const;

export type EmployeeOption = {
  id: string;
  name: string;
  departmentId: string;
  departmentName: string;
};

const employeeSchema = z.object({
  id: z.string(),
  fullName: z.string().trim().min(2, "Nama minimal 2 karakter.").max(100, "Nama maksimal 100 karakter."),
  employeeCode: z.string().trim().max(30, "ID karyawan maksimal 30 karakter."),
  departmentId: z.string().regex(UUID_RE, "Pilih departemen."),
  status: z.enum(["active", "inactive"]),
});

export async function saveEmployeeAction(_p: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole([...MANAGE]);

  const parsed = employeeSchema.safeParse({
    id: String(formData.get("id") ?? ""),
    fullName: String(formData.get("fullName") ?? ""),
    employeeCode: String(formData.get("employeeCode") ?? ""),
    departmentId: String(formData.get("departmentId") ?? ""),
    status: String(formData.get("status") ?? "active"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const v = parsed.data;
  if (v.id && !UUID_RE.test(v.id)) return { error: "Data tidak valid." };

  // Spasi ganda dirapikan; duplikat huruf besar/kecil ditolak oleh indeks unik name_normalized
  const row = {
    full_name: v.fullName.replace(/\s+/g, " "),
    employee_code: v.employeeCode || null,
    department_id: v.departmentId,
    status: v.status,
  };

  const supabase = await createClient();
  const { error } = v.id
    ? await supabase.from("employees").update(row).eq("id", v.id)
    : await supabase.from("employees").insert(row);

  if (error) {
    if (error.message.includes("employees_name_normalized_key"))
      return { error: "Karyawan dengan nama tersebut sudah terdaftar." };
    if (error.message.includes("employees_code_key"))
      return { error: "ID karyawan sudah digunakan karyawan lain." };
    return { error: friendlyError(error) };
  }

  revalidatePath("/employees");
  return { success: "Karyawan berhasil disimpan." };
}

// Karyawan yang punya riwayat transaksi tidak pernah dihapus — hanya dinonaktifkan.
export async function setEmployeeStatusAction(_p: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole([...MANAGE]);

  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!UUID_RE.test(id) || !["active", "inactive"].includes(status)) return { error: "Data tidak valid." };

  const supabase = await createClient();
  const { error } = await supabase.from("employees").update({ status }).eq("id", id);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/employees");
  return { success: "Status diperbarui." };
}

// ---- Dipakai komponen autocomplete (form pengambilan) ----

type Joined = { id: string; full_name: string; department_id: string; departments: { name: string } | { name: string }[] | null };

function toOption(e: Joined): EmployeeOption {
  const dept = Array.isArray(e.departments) ? e.departments[0] : e.departments;
  return { id: e.id, name: e.full_name, departmentId: e.department_id, departmentName: dept?.name ?? "-" };
}

export async function searchEmployeesAction(q: string): Promise<EmployeeOption[]> {
  await requireRole([...MANAGE]);
  const term = sanitizeSearch(q).toLowerCase();
  if (!term) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("employees")
    .select("id, full_name, department_id, departments(name)")
    .eq("status", "active")
    .ilike("name_normalized", `%${term}%`)
    .order("full_name")
    .limit(8);

  return ((data ?? []) as Joined[]).map(toOption);
}

export async function createEmployeeInlineAction(
  name: string,
  departmentId: string
): Promise<{ ok: true; employee: EmployeeOption } | { ok: false; error: string }> {
  await requireRole([...MANAGE]);
  if (!UUID_RE.test(departmentId)) return { ok: false, error: "Pilih departemen." };

  const supabase = await createClient();
  // fn_upsert_employee mengembalikan karyawan yang sudah ada bila nama (ternormalisasi) sama
  const { data, error } = await supabase.rpc("fn_upsert_employee", {
    p_full_name: name,
    p_department_id: departmentId,
  });
  if (error) return { ok: false, error: friendlyError(error) };

  const { data: emp } = await supabase
    .from("employees")
    .select("id, full_name, department_id, status, departments(name)")
    .eq("id", (data as { id: string }).id)
    .single();

  if (!emp) return { ok: false, error: "Karyawan tidak ditemukan." };
  if (emp.status !== "active") return { ok: false, error: `Karyawan "${emp.full_name}" berstatus nonaktif.` };

  revalidatePath("/employees");
  return { ok: true, employee: toOption(emp as Joined) };
}
