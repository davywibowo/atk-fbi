import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { RoleCode } from "@/lib/permissions";

export type SessionProfile = {
  id: string;
  email: string;
  fullName: string;
  role: RoleCode;
};

// Dipanggil berkali-kali dalam satu request, query hanya sekali (cache).
export const getSessionProfile = cache(async (): Promise<SessionProfile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, role_code, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;

  return {
    id: user.id,
    email: profile.email ?? user.email ?? "",
    fullName: profile.full_name ?? "",
    role: profile.role_code as RoleCode,
  };
});

export async function requireProfile(): Promise<SessionProfile> {
  const profile = await getSessionProfile();
  if (!profile) redirect("/login");
  return profile;
}

/**
 * WAJIB dipanggil di awal setiap Server Action / Route Handler yang
 * mengubah data. Middleware saja tidak cukup: Server Action dapat
 * dipanggil langsung, dan database tetap menjadi lapisan terakhir (RLS + RPC).
 */
export async function requireRole(allowed: RoleCode[]): Promise<SessionProfile> {
  const profile = await requireProfile();
  if (!allowed.includes(profile.role)) redirect("/forbidden");
  return profile;
}
