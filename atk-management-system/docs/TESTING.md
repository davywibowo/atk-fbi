# Pengujian

## A. Uji database otomatis (SQL)

Seluruh skrip memakai `begin … rollback`, jadi aman dijalankan berulang. Prasyarat: migrasi + (untuk 001/002) `seed.sql` sudah diterapkan dan ada minimal satu Super Admin.

```bash
psql "$DATABASE_URL" -f supabase/tests/001_stock_flow.sql   # stok masuk, pengambilan/pack, idempotensi, stok kurang, pembatalan, pelindung data
psql "$DATABASE_URL" -f supabase/tests/002_reporting.sql    # fungsi agregasi dashboard & laporan
psql "$DATABASE_URL" -f supabase/tests/003_roles.sql        # batas hak akses Viewer & Admin ATK
```

Keluaran yang diharapkan: `SEMUA UJI LULUS`, `SEMUA UJI AGREGASI LULUS`, dan `Uji Viewer lulus` / `Uji Admin ATK lulus` / `UJI PERAN SELESAI`. Untuk 003, buat dulu satu pengguna Viewer dan satu Admin ATK, kalau tidak bagian itu dilewati (`DILEWATI`). Jalankan di **staging**, bukan di database produksi yang berisi data nyata.

**Uji transaksi bersamaan:** buka tiga sesi `psql` sekaligus yang memanggil `fn_create_withdrawal` untuk produk yang stoknya hanya cukup untuk satu pengambilan. Hasil yang benar: tepat satu berhasil, sisanya ditolak "Stok … tidak cukup", stok akhir tidak negatif.

## B. Pemeriksaan kode aplikasi

```bash
npm run typecheck    # TypeScript
npm run lint         # ESLint
npm run build        # build produksi (butuh env; boleh nilai dummy hanya untuk build)
```

## C. Skenario uji manual (di browser, setelah login)

### Akses & peran
- Belum login membuka `/dashboard` → diarahkan ke `/login?next=/dashboard`; setelah masuk kembali ke `/dashboard`.
- Email/kata sandi salah → "Email atau kata sandi salah."
- Viewer membuka `/users` atau `/withdrawals/create` → `/forbidden`. Admin ATK membuka `/audit-logs` → `/forbidden`.
- Nonaktifkan pengguna → sesinya keluar pada permintaan berikutnya dan tidak dapat masuk lagi.
- Tampilan mobile: menu hamburger membuka sidebar dan menutup saat pindah halaman.

### Master data
Tambah kategori → departemen → produk (satuan dasar `Pcs`, alternatif `Pack` isi 12). Stok produk baru tetap 0 sampai ada Stok Masuk.

### Stok
1. Stok Masuk *Pulpen Standard*, satuan **Pack**, jumlah 5 → pratinjau +60 Pcs; stok 100 → 160.
2. Pergerakan Stok: baris Masuk `+60 Pcs (5 Pack)`, `100 → 160`, ada nama pembuat.
3. Penyesuaian mode *hasil hitung fisik* = 150, alasan *opname* → stok 150, baris Penyesuaian `-10`.
4. Admin ATK: tombol Penyesuaian tidak tampil; `/inventory/adjust` langsung "Akses ditolak". Viewer: tombol Stok Masuk tidak tampil.
5. Penyesuaian yang membuat stok negatif → ditolak dengan pesan Indonesia, stok tidak berubah.

### Pengambilan
1. Budi Santoso, *Pulpen Standard*, **Pcs** × 2 → Rp6.000; ganti **Pack** × 1 → Rp30.000.
2. Simpan 2 Pack (stok 160 → 136) → halaman detail; Pergerakan Stok ada `-24 Pcs`.
3. Pilih Budi lagi → panel riwayat menampilkan transaksi tadi.
4. Ubah harga Pack di Produk → buka transaksi lama: harga tetap (snapshot).
5. Klik "Simpan" dua kali cepat → hanya satu transaksi.
6. Ambil melebihi stok → "Stok … tidak cukup", stok tidak berubah.
7. Super Admin membatalkan → stok kembali, status Dibatalkan; Admin ATK tidak melihat form pembatalan.
8. Ketik nama baru → pilih departemen → tersimpan sebagai karyawan baru; ketik ulang dengan huruf besar/kecil berbeda → karyawan yang sama.

### Dashboard & riwayat
- Buat beberapa transaksi lintas departemen/produk → kartu, grafik departemen, dan produk teratas sesuai.
- Periode tanpa transaksi → grafik menampilkan pesan kosong, kartu 0.
- Batalkan satu transaksi → pengeluaran di Dashboard dan total di Riwayat berkurang.
- Riwayat: filter produk/bulan, urut Total, pindah halaman → filter terbawa.
- Viewer: Dashboard, Riwayat, detail terbuka; `/withdrawals` ditolak.

### Laporan & ekspor
- *Pengambilan Bulanan* + filter departemen → Ekspor Excel → cocokkan header, periode, filter, Rupiah, total, dan sheet ringkasan dengan layar.
- Viewer: tombol Ekspor tidak ada; `/reports/monthly/export` langsung → 403.

### Audit log, pengguna, Realtime
- Audit Log memuat login, pembuatan pengguna, ekspor, pengambilan beserta pelaku dan waktu.
- Buat Admin ATK baru → login di jendela lain → `/users` dan `/audit-logs` ditolak.
- Realtime: buka Dashboard di dua browser; catat pengambilan di yang pertama → yang kedua berubah dalam beberapa detik tanpa refresh.

### Persistensi
Keluar-masuk dari perangkat lain; semua data tetap ada.

## D. Backup & pemulihan
Lihat [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md) bagian 3–5; latih satu kali di proyek staging.
