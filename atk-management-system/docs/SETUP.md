# Panduan Setup

Ada dua jalur database. Pilih **A (Supabase Cloud)** bila ingin cepat dan tanpa Docker; pilih **B (Supabase lokal)** bila ingin bekerja offline.

## 0. Prasyarat

- **Node.js 18.18 atau lebih baru** (`node -v`). Disarankan versi LTS.
- Akun **Supabase** (<https://supabase.com>) untuk jalur A, atau **Docker** + Supabase CLI untuk jalur B.
- *(Opsional)* `psql` bila ingin menjalankan skrip uji SQL.

## 1. Pasang dependensi aplikasi

Dari folder utama proyek:

```bash
npm run setup
```

(sama dengan `cd web && npm install`)

## 2A. Database — Supabase Cloud

1. Buat proyek baru di Supabase. Catat **Project URL** dan kunci API di *Project Settings → API*.
2. Buka **SQL Editor → New query**, tempel seluruh isi [`supabase/setup_all.sql`](../supabase/setup_all.sql), lalu **Run**. Berkas ini adalah gabungan 7 migrasi berurutan.
   - Alternatif dengan CLI: `npx supabase login` → `npx supabase link --project-ref <ref>` → `npx supabase db push`.
3. *(Opsional, hanya untuk mencoba)* tempel dan jalankan [`supabase/seed.sql`](../supabase/seed.sql) untuk data contoh (departemen, kategori, karyawan, produk beserta saldo awal). **Jangan** dijalankan di produksi.
4. **Matikan pendaftaran publik**: *Authentication → Providers → Email* (atau *Sign In / Providers*, tergantung versi dashboard) → nonaktifkan *Allow new users to sign up*. Pengguna dibuat oleh Super Admin dari dalam aplikasi.

## 2B. Database — Supabase lokal (Docker)

```bash
npx supabase init          # sekali saja; jawab "n" untuk pengaturan VS Code/IntelliJ
npx supabase start         # mencetak API URL, anon key, service_role key
npx supabase db reset      # menerapkan migrasi di supabase/migrations/ lalu seed.sql
```

Studio lokal: <http://127.0.0.1:54323>. Gunakan URL dan kunci yang dicetak `supabase start` pada langkah 3.

## 3. Isi variabel lingkungan

```bash
cp web/.env.example web/.env.local        # Windows: copy web\.env.example web\.env.local
```

Edit `web/.env.local`:

| Variabel | Dari mana | Catatan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API → Project URL | Aman di browser |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API → `anon` / publishable key | Aman di browser |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` / secret key | **RAHASIA.** Hanya server. Jangan beri awalan `NEXT_PUBLIC_`, jangan di-commit |

Jika variabel belum diisi, aplikasi menampilkan pesan "Konfigurasi belum lengkap" (bukan error panjang). Setelah mengubah `.env.local`, **restart** `npm run dev`.

## 4. Buat akun Super Admin pertama

Supabase Dashboard → **Authentication → Users → Add user → Create new user**:

- isi email dan kata sandi,
- **centang *Auto Confirm User*** (tanpa ini akun belum terkonfirmasi dan tidak bisa masuk).

Pengguna pertama yang dibuat otomatis menjadi **Super Admin** (diatur trigger database). Pengguna berikutnya berperan Viewer sampai diubah Super Admin, dan sebaiknya dibuat dari menu **Pengguna** di dalam aplikasi.

> Buat minimal **dua** Super Admin agar tidak terkunci bila salah satu akun bermasalah.

## 5. Jalankan

```bash
npm run dev          # pengembangan → http://localhost:3000
```

Produksi lokal: `npm run build` lalu `npm run start`.

Masuk dengan akun pada langkah 4. Urutan pengisian data yang disarankan: **Departemen → Kategori → Karyawan → Produk → saldo awal** (lewat *Stok Masuk* atau *Penyesuaian Stok* dengan alasan "opname").

## 6. Deploy ke Vercel

1. Dorong proyek ke Git (GitHub/GitLab).
2. Di Vercel: **Add New Project**, pilih repositori, set **Root Directory = `web`**.
3. Isi tiga Environment Variables di atas (tanpa *Expose to browser* untuk `SUPABASE_SERVICE_ROLE_KEY`).
4. Deploy. Pakai domain **HTTPS**.
5. Di Supabase → *Authentication → URL Configuration*, set **Site URL** ke domain produksi Anda.

Checklist go-live lengkap ada di bagian bawah halaman ini.

## Pemecahan masalah

| Gejala | Penyebab & solusi |
|---|---|
| Halaman bertuliskan "Konfigurasi belum lengkap" | `web/.env.local` belum ada/kosong. Lihat langkah 3, lalu restart `npm run dev`. |
| "Email atau kata sandi salah" padahal benar | Akun belum dikonfirmasi. Di Dashboard → Users, konfirmasi pengguna atau buat ulang dengan *Auto Confirm User*. |
| Setelah masuk langsung ke "Akses ditolak" / keluar sendiri | Profil nonaktif (`profiles.is_active = false`) atau peran Viewer. Cek tabel `profiles`. |
| Menu Pengguna error "service role" | `SUPABASE_SERVICE_ROLE_KEY` belum diisi / salah / ada awalan `NEXT_PUBLIC_`. |
| `permission denied` / data kosong padahal ada | Migrasi belum lengkap (harus 7). Jalankan ulang `setup_all.sql` pada proyek **kosong**. |
| Indikator "Offline" di header | Realtime tidak tersambung. Pastikan tabel `products`, `transactions`, `stock_movements` ada di publikasi `supabase_realtime` (migrasi 4 menambahkannya). Aplikasi tetap bekerja; hanya penyegaran otomatis yang mati. |
| Error saat `npm install` | Pastikan Node ≥ 18.18. Hapus `web/node_modules` dan `web/package-lock.json` lalu ulangi. |
| Next.js 16? | Proyek ini dipin ke Next.js 15 (`middleware.ts`). Pada Next.js 16 ganti nama `src/middleware.ts` → `src/proxy.ts` dan fungsi `middleware` → `proxy`. |

## Checklist go-live

1. **Database**: terapkan 7 migrasi pada proyek produksi. Jangan jalankan `seed.sql`.
2. **Staging dulu**: jalankan `supabase/tests/001`, `002`, `003` (lihat [TESTING.md](TESTING.md)).
3. **Auth**: akun Super Admin pertama + cadangan; pendaftaran publik dimatikan.
4. **Vercel**: Root Directory `web`, tiga env var terisi, domain HTTPS, Site URL Supabase sesuai.
5. **Pengaturan**: isi nama perusahaan di menu *Pengaturan* (muncul di header Excel).
6. **Data awal**: departemen, kategori, karyawan, produk, lalu saldo awal stok.
7. **Backup**: aktifkan backup otomatis/PITR Supabase, jadwalkan `supabase/scripts/backup.sh`, latih satu kali pemulihan ([BACKUP_RECOVERY.md](BACKUP_RECOVERY.md)).
