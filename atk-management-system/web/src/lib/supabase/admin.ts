import "server-only";
import { createClient } from "@supabase/supabase-js";

// Klien service role: MELEWATI RLS. Hanya untuk Server Action yang sudah
// memverifikasi peran Super Admin (mis. membuat pengguna).
// `server-only` membuat build gagal jika file ini terimpor ke kode klien.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}
