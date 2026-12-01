"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Sinkronisasi antar-pengguna lewat Supabase Realtime.
// Saat produk (stok), transaksi, atau pergerakan stok berubah di perangkat mana pun,
// halaman yang sedang dibuka memuat ulang data dari database (sumber kebenaran).
// Realtime tunduk pada RLS: pengguna hanya menerima perubahan yang boleh dilihatnya.
export function RealtimeSync() {
  const router = useRouter();
  const [status, setStatus] = useState<"connecting" | "live" | "offline">("connecting");

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    // Gabungkan rentetan perubahan (mis. satu transaksi mengubah banyak baris) menjadi satu refresh
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 700);
    };

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);

      channel = supabase
        .channel("atk-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "products" }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "transactions" }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "stock_movements" }, refresh)
        .subscribe((s) => {
          if (cancelled) return;
          setStatus(s === "SUBSCRIBED" ? "live" : "offline");
        });
    })();

    // Segarkan saat tab kembali aktif (menutup celah bila koneksi sempat terputus)
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [router]);

  const color = status === "live" ? "bg-emerald-500" : status === "connecting" ? "bg-amber-400" : "bg-slate-300";
  const text = status === "live" ? "Sinkron langsung aktif" : status === "connecting" ? "Menghubungkan..." : "Sinkron langsung terputus";

  return (
    <span className="hidden items-center gap-1.5 text-xs text-slate-500 sm:inline-flex" title={text} role="status">
      <span className={`h-2 w-2 rounded-full ${color}`} aria-hidden />
      {status === "live" ? "Live" : status === "connecting" ? "..." : "Offline"}
    </span>
  );
}
