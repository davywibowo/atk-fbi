# Database (Supabase / PostgreSQL)

## Isi folder

| Berkas | Fungsi |
|---|---|
| `migrations/…0001_schema.sql` | 12 tabel, constraint, indeks (termasuk pencarian trigram untuk autocomplete) |
| `migrations/…0002_security_triggers.sql` | Helper peran, penjaga stok, data permanen, audit otomatis, audit login |
| `migrations/…0003_rpc_functions.sql` | Fungsi atomik: produk, karyawan, stok masuk, penyesuaian, pengambilan, pembatalan, riwayat karyawan, view `v_products` |
| `migrations/…0004_rls_policies.sql` | RLS semua tabel, pencabutan hak akses, grant fungsi, Realtime |
| `migrations/…0005_product_update.sql` | `fn_update_product`: ubah produk + satuan secara atomik |
| `migrations/…0006_reporting_functions.sql` | Agregasi dashboard & ringkasan riwayat (invoker, mengikuti RLS) |
| `migrations/…0007_settings_and_export_log.sql` | Tabel `app_settings` (nama perusahaan), `fn_log_report_export`, audit untuk tabel tanpa kolom `id` |
| `setup_all.sql` | Gabungan ketujuh migrasi (untuk SQL Editor). Dibuat otomatis, jangan diedit |
| `seed.sql` | Data contoh pengembangan — **jangan** dijalankan di produksi; aman diulang |
| `tests/001_stock_flow.sql` | Uji alur stok (di-rollback) |
| `tests/002_reporting.sql` | Uji fungsi agregasi (di-rollback) |
| `tests/003_roles.sql` | Uji batas hak akses Viewer & Admin ATK |
| `scripts/backup.sh` | Arsip logis harian (`public` + `auth.users/identities`), verifikasi, retensi |
| `scripts/bundle-migrations.sh` | Membuat ulang `setup_all.sql` dari `migrations/` |

## Cara menerapkan

**Tanpa CLI (paling mudah):** SQL Editor → tempel `setup_all.sql` → Run (pada proyek kosong).

**Dengan Supabase CLI:**

```bash
npx supabase link --project-ref <ref-proyek>
npx supabase db push                                   # menjalankan 7 migrasi berurutan
psql "$DATABASE_URL" -f supabase/seed.sql              # hanya lingkungan pengembangan
```

**Lokal (Docker):** `npx supabase init` (sekali) → `npx supabase start` → `npx supabase db reset` (migrasi + `seed.sql`).

Setelah mengubah/menambah migrasi: `npm run db:bundle` (dari folder utama) untuk memperbarui `setup_all.sql`.

## Wajib dilakukan sebelum dipakai

1. **Matikan pendaftaran publik** (Authentication → Providers → Email → *Allow new users to sign up* nonaktif). Pengguna dibuat Super Admin lewat Server Action memakai service role key (hanya di server).
2. **Pengguna pertama otomatis Super Admin**; berikutnya `viewer` sampai diubah Super Admin. Buat akun Super Admin Anda lebih dulu.
3. **Backup**: aktifkan backup harian (paket Pro) dan Point-in-Time Recovery untuk data keuangan; uji pemulihan ke proyek terpisah minimal sekali.

## Keputusan desain

- **Stok hanya berubah lewat fungsi RPC.** `UPDATE products SET current_stock` langsung ditolak trigger; setiap perubahan tercatat di `stock_movements` (append-only) dengan `stock_before`/`stock_after`.
- **Anti submit ganda**: `fn_create_withdrawal` menerima `idempotency_key` (UUID dibuat klien sekali per form); submit ulang mengembalikan transaksi yang sama.
- **Konkurensi**: baris produk dikunci berurutan menurut `id` (`FOR UPDATE`) — dua transaksi bersamaan tidak membuat stok negatif dan tidak deadlock.
- **Snapshot harga & nama**: `transaction_details` menyimpan harga, nama produk, satuan, dan konversi saat transaksi; `transactions` menyimpan nama karyawan/departemen. Mengubah master tidak mengubah riwayat.
- **Pembatalan = reversal**, bukan hapus.
- **Satuan fleksibel**: `product_units` mendukung satu satuan dasar (konversi 1) dan sejumlah satuan alternatif.
- **Stok negatif** hanya bisa diaktifkan Super Admin per produk (`allow_negative_stock`).
- **Zona waktu**: tanggal transaksi default memakai `Asia/Jakarta`.

## Hak akses

Lihat tabel peran di [README utama](../README.md#peran-pengguna). Untuk mengizinkan Admin ATK melakukan penyesuaian stok, lihat bagian terakhir [docs/FEATURES.md](../docs/FEATURES.md).

## Catatan verifikasi

Ketujuh migrasi, `seed.sql`, dan ketiga skrip uji telah dijalankan pada PostgreSQL 16 dengan stub minimal skema `auth`, tanpa error. Pengujian terhadap Supabase sungguhan (khususnya audit login via `auth.users.last_sign_in_at` dan Realtime) tetap perlu dilakukan di proyek Anda — pastikan entri `login` muncul di audit log setelah masuk pertama kali.
