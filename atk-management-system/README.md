# ATK Management System

Aplikasi web untuk mengelola **alat tulis kantor (ATK)**: master produk, stok masuk, pengambilan oleh karyawan, riwayat, dashboard, laporan Excel, audit log, dan manajemen pengguna. Seluruh antarmuka berbahasa Indonesia.

**Teknologi:** Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Realtime) · ExcelJS · Recharts.

## Struktur proyek

```
atk-management-system/
├── web/        Aplikasi Next.js (siap dijalankan: package.json, src/, .env.example)
├── supabase/   Database: migrations/, setup_all.sql, seed.sql, tests/, scripts/
├── docs/       SETUP.md · FEATURES.md · TESTING.md · BACKUP_RECOVERY.md
└── package.json  Pintasan perintah (npm run setup / dev / build)
```

## Menjalankan (ringkas)

Butuh **Node.js 18.18+** dan sebuah proyek **Supabase** (gratis cukup untuk mencoba).

```bash
# 1. Pasang dependensi aplikasi
npm run setup

# 2. Siapkan database: buka Supabase → SQL Editor → tempel isi supabase/setup_all.sql → Run
#    (opsional, data contoh untuk percobaan: supabase/seed.sql)

# 3. Isi kunci Supabase
cp web/.env.example web/.env.local      # Windows: copy web\.env.example web\.env.local
#    lalu edit web/.env.local (URL, anon key, service role key)

# 4. Jalankan
npm run dev                              # buka http://localhost:3000
```

Sebelum bisa masuk, buat pengguna pertama di Supabase (**Authentication → Users → Add user**, centang *Auto Confirm User*). Pengguna pertama otomatis menjadi **Super Admin**.

➡️ Langkah lengkap beserta gambaran tiap langkah: **[docs/SETUP.md](docs/SETUP.md)**

## Peran pengguna

| Aksi | Super Admin | Admin ATK | Viewer |
|---|:-:|:-:|:-:|
| Lihat dashboard, stok, riwayat, laporan | ✓ | ✓ | ✓ |
| Kelola produk, kategori, departemen, karyawan | ✓ | ✓ | – |
| Stok masuk, catat pengambilan, ekspor Excel | ✓ | ✓ | – |
| Penyesuaian stok, pembatalan transaksi | ✓ | – | – |
| Kelola pengguna, pengaturan, audit log | ✓ | – | – |

Hak akses dijaga berlapis (middleware → Server Action → RLS/RPC di database); menyembunyikan menu hanya kenyamanan, bukan keamanan.

## Dokumentasi

| Berkas | Isi |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Setup lokal, setup Supabase, akun pertama, deploy ke Vercel, pemecahan masalah |
| [docs/FEATURES.md](docs/FEATURES.md) | Penjelasan tiap modul dan aturan bisnis |
| [docs/TESTING.md](docs/TESTING.md) | Uji database otomatis + skenario uji manual per modul |
| [docs/BACKUP_RECOVERY.md](docs/BACKUP_RECOVERY.md) | Backup dan prosedur pemulihan |
| [supabase/README.md](supabase/README.md) | Skema, migrasi, keputusan desain database |
| [web/README.md](web/README.md) | Perintah pengembangan dan struktur kode `src/` |

## Status verifikasi

Sudah diperiksa: `tsc` (tipe) bersih, `eslint` bersih, `next build` sukses, halaman login & redirect proteksi route berjalan, **7 migrasi + seed + 3 skrip uji SQL lulus** pada PostgreSQL 16 (termasuk uji 3 pengambilan serentak pada stok terbatas: hanya 1 yang lolos, stok tidak pernah negatif).

**Belum** diuji: alur login/Realtime/pembuatan pengguna terhadap proyek Supabase sungguhan (Auth dan Realtime hanya bisa diuji di proyek Anda) serta uji klik di browser. Ikuti [docs/TESTING.md](docs/TESTING.md) di lingkungan *staging* sebelum dipakai produksi.
