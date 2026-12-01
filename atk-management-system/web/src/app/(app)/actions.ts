"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut(); // hanya menutup sesi; data di database tidak terpengaruh
  redirect("/login");
}
