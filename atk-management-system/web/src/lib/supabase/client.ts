import { createBrowserClient } from "@supabase/ssr";

// Klien browser: dipakai untuk langganan Supabase Realtime.
// Mutasi data tetap lewat Server Action / RPC di server.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
