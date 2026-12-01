import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function getCompanyName(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", "company_name").maybeSingle();
  return data?.value?.trim() || "ATK Management System";
}
