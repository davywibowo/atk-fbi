# Backup & Pemulihan — ATK Management System

Seluruh data aplikasi tersimpan di PostgreSQL (Supabase). Aplikasi tidak menyimpan data penting di browser maupun Vercel, sehingga **pemulihan = memulihkan database**.

## 1. Lapisan perlindungan

| Lapisan | Mekanisme | Catatan |
|---|---|---|
| Pencegahan | Transaksi, pergerakan stok, dan audit log tidak dapat diubah/dihapus (trigger + hak akses). Pembatalan memakai *reversal*. | Mengurangi kebutuhan pemulihan akibat salah input |
| Backup utama | Backup otomatis Supabase (harian, paket Pro ke atas) | Aktifkan; cek di *Project → Database → Backups* |
| Pemulihan titik waktu | Point-in-Time Recovery (add-on Supabase) | Disarankan untuk data keuangan; memungkinkan kembali ke menit tertentu |
| Arsip sekunder | `supabase/scripts/backup.sh` (pg_dump `public` + `auth.users/identities`) | Salinan di luar Supabase; simpan terenkripsi di lokasi terpisah |

Backup tidak menggantikan satu sama lain. Minimal gunakan backup utama **dan** arsip sekunder.

## 2. Setelan yang harus dicek sebelum go-live

- [ ] Backup otomatis aktif dan terlihat daftar backup terbaru.
- [ ] PITR diaktifkan bila kehilangan data beberapa jam tidak dapat diterima.
- [ ] `backup.sh` terjadwal (cron/CI) dan hasilnya disalin ke penyimpanan terpisah.
- [ ] Kunci `SUPABASE_SERVICE_ROLE_KEY` hanya ada di environment server (Vercel), tidak di repositori.
- [ ] Pendaftaran publik Supabase Auth dimatikan.
- [ ] Minimal dua akun Super Admin aktif (agar tidak terkunci).

## 3. Prosedur pemulihan

### A. Salah input / transaksi keliru (paling sering)
Tidak perlu pemulihan database. Super Admin membatalkan transaksi dari halaman detail (stok kembali otomatis) lalu mencatat ulang. Salah stok masuk dikoreksi lewat *Penyesuaian Stok*.

### B. Data rusak/terhapus di proyek yang sama
1. Hentikan penulisan: umumkan jeda input, atau sementara nonaktifkan akun non-Super Admin.
2. Catat waktu terakhir data masih benar.
3. Supabase Dashboard → *Database → Backups* → pilih backup (atau PITR ke waktu tertentu) → **Restore**. Proses ini menimpa database proyek.
4. Verifikasi (bagian 4), lalu buka kembali akses.
5. Data yang dicatat setelah titik pemulihan harus diinput ulang — rekonstruksi dari audit log bila perlu (sebelum dipulihkan, ekspor audit log dan laporan pergerakan stok sebagai bukti).

### C. Pemulihan ke proyek Supabase baru (bencana / pindah proyek)
> Prosedur ini memakai arsip sekunder dan **belum diuji terhadap proyek Anda**. Latih di proyek staging terlebih dahulu.

1. Buat proyek Supabase baru; matikan pendaftaran publik.
2. Terapkan migrasi **1–7** (`supabase db push`) agar skema, fungsi, trigger, dan RLS sama. Jangan jalankan `seed.sql`.
3. Pulihkan akun login terlebih dahulu (profil memiliki relasi ke `auth.users`):
   ```bash
   pg_restore --data-only --no-owner -d "$TARGET_DB_URL" atk-auth-<stempel>.dump
   ```
   Catatan: trigger pembuat profil otomatis dapat membuat baris `profiles` baru saat `auth.users` dipulihkan. Bila terjadi bentrok, kosongkan `public.profiles` sebelum langkah 4.
4. Pulihkan data aplikasi:
   ```bash
   pg_restore --data-only --no-owner --disable-triggers -d "$TARGET_DB_URL" atk-public-<stempel>.dump
   ```
   `--disable-triggers` perlu hak superuser; di Supabase gunakan sesi `postgres` dan bila ditolak, jalankan `set session_replication_role = replica;` pada sesi yang sama sebelum restore, lalu kembalikan ke `origin`.
5. Perbarui `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` di Vercel, lalu deploy ulang.
6. Verifikasi (bagian 4).

## 4. Daftar verifikasi setelah pemulihan

1. Login Super Admin berhasil; daftar pengguna dan peran sesuai.
2. Jalankan `supabase/tests/001_stock_flow.sql` dan `002_reporting.sql` pada **staging** (jangan di produksi bila data tidak boleh tersentuh; keduanya di-rollback, tetapi tetap sebaiknya di staging).
3. Cocokkan stok: untuk beberapa produk, `stock_after` pergerakan terakhir harus sama dengan `products.current_stock`:
   ```sql
   select p.sku, p.current_stock, m.stock_after
   from public.products p
   join lateral (select stock_after from public.stock_movements
                 where product_id = p.id order by created_at desc, id desc limit 1) m on true
   where p.current_stock <> m.stock_after;   -- hasil harus kosong
   ```
4. Cocokkan total transaksi: `sum(total_amount)` per bulan sama dengan laporan *Pengeluaran per Departemen*.
5. Buat satu transaksi uji lalu batalkan; pastikan stok kembali.

## 5. Jadwal rutin

| Frekuensi | Tindakan |
|---|---|
| Harian | `backup.sh` berjalan; periksa log |
| Bulanan | Unduh arsip terbaru dan buka daftar isinya (`pg_restore --list`) |
| Triwulan | Latihan pemulihan penuh ke proyek staging (prosedur C) dan catat durasinya |
| Setiap perubahan skema | Backup manual sebelum `supabase db push` ke produksi |

## 6. Keamanan arsip
Arsip berisi nama karyawan dan riwayat pengambilan. Enkripsi (mis. `age`/`gpg`), batasi akses, dan hapus sesuai kebijakan retensi perusahaan (`RETENTION_DAYS`).
