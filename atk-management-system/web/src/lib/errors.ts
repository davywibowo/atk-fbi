// Mengubah error Supabase/PostgREST menjadi pesan Bahasa Indonesia.
// Pesan RAISE dari fungsi database kita sudah berbahasa Indonesia dan aman ditampilkan;
// pesan mentah PostgreSQL tidak boleh bocor ke pengguna.
const RAW = /violates|duplicate key|permission denied|row-level security|relation|column|syntax|function/i;

export function friendlyError(
  error: { code?: string; message?: string } | null | undefined,
  fallback = "Terjadi kesalahan. Silakan coba lagi."
): string {
  if (!error) return fallback;
  const msg = error.message ?? "";
  const code = error.code ?? "";

  if (["P0001", "23505", "42501"].includes(code) && msg && !RAW.test(msg)) return msg;

  switch (code) {
    case "23505":
      return "Data dengan nilai yang sama sudah ada.";
    case "23503":
      return "Data masih digunakan oleh data lain.";
    case "42501":
      return "Anda tidak memiliki izin untuk tindakan ini.";
    case "23514":
      return "Nilai yang dimasukkan tidak memenuhi aturan data.";
    default:
      return fallback;
  }
}
