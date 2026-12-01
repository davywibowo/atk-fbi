# Fitur dan Aturan Bisnis

## Autentikasi dan otorisasi

Login email + kata sandi (Supabase Auth). Hak akses diperiksa berlapis:

| Lapisan | Peran |
|---|---|
| `middleware.ts` | Memvalidasi sesi (`getUser()`), memeriksa profil aktif, menerapkan aturan route di `lib/permissions.ts` |
| `(app)/layout.tsx` | Memastikan profil aktif; menyaring menu sesuai peran |
| `requireRole([...])` di `lib/auth.ts` | Wajib di awal setiap Server Action yang mengubah data |
| RLS + RPC di database | Pertahanan terakhir; tetap menolak walau lapisan di atas terlewati |

Akun yang dinonaktifkan (`profiles.is_active = false`) dikeluarkan pada permintaan berikutnya dan juga diblokir di layanan Auth.

## Master data (Super Admin & Admin ATK)

- **Produk**: SKU (tidak dapat diubah), kategori, satuan dasar + satuan alternatif (mis. Pcs dan Pack isi 12) masing-masing dengan harga, stok minimum, arsip.
- **Kategori**, **Departemen**, **Karyawan** (cari, filter, tambah, ubah, nonaktifkan).
- Stok awal **tidak** diisi di form produk. Stok hanya berubah lewat Stok Masuk, Pengambilan, atau Penyesuaian agar semuanya tercatat.
- Mengubah harga atau isi pack hanya berlaku untuk transaksi berikutnya; riwayat memakai snapshot.

## Stok (`/inventory`)

- **Saldo stok** per produk dengan penanda Aman / Menipis / Habis dan filter.
- **Stok Masuk**: pilih produk dan satuan (mis. 5 Pack = +60 Pcs); pratinjau perkiraan, angka final dihitung database.
- **Penyesuaian** (khusus Super Admin): isi selisih *atau* hasil hitung fisik; alasan `koreksi`, `rusak`, `hilang`, atau `opname`; catatan wajib (min. 5 karakter). Ditolak bila membuat stok negatif.
- **Pergerakan Stok**: jejak append-only (jenis, jumlah, stok sebelum → sesudah, pembuat), filter produk/jenis/tanggal (WIB).

## Pengambilan oleh karyawan (`/withdrawals`)

- Autocomplete karyawan; departemen terisi otomatis; nama baru dapat langsung ditambahkan (dicegah duplikat huruf besar/kecil).
- Panel riwayat karyawan: terakhir mengambil, jumlah transaksi, total pengeluaran, 5 transaksi terakhir.
- Beberapa produk dalam satu transaksi; harga dan subtotal otomatis.
- **Harga tidak dikirim dari browser**: server hanya menerima produk, satuan, jumlah. Database mengambil harga resmi dan menyimpannya sebagai snapshot.
- **Anti transaksi ganda**: satu kunci idempotensi per form; klik ganda/kirim ulang mengembalikan transaksi yang sama.
- **Stok** divalidasi dan dipotong atomik dengan penguncian baris; transaksi bersamaan tidak dapat membuat stok negatif.
- **Pembatalan** (Super Admin): wajib alasan; stok kembali lewat pergerakan `reversal`; transaksi ditandai *Dibatalkan*, tidak dihapus.
- Tanggal transaksi tidak boleh di masa depan; tanggal mundur diizinkan.

## Riwayat transaksi (`/history`) — semua peran

Cari nama karyawan; filter departemen, produk, status, rentang tanggal atau bulan & tahun; urut per kolom; pagination 20 data. Ringkasan (jumlah & total pengeluaran) dihitung database; transaksi dibatalkan tidak dihitung. Detail menampilkan pembuat, waktu, dan harga snapshot.

## Dashboard

Kartu: produk aktif, total stok (jumlah kasar satuan dasar, bukan nilai persediaan), transaksi pada periode, pengeluaran ATK, stok menipis. Grafik: pengeluaran 12 bulan, per departemen, produk teratas. Daftar: stok menipis, stok masuk terbaru, pengambilan terbaru. Filter tanggal + pintasan (Bulan ini, Bulan lalu, 30 hari, Tahun ini); hari dibaca sebagai hari kalender WIB.

## Laporan dan ekspor Excel (`/reports`)

Tujuh laporan: **Pengambilan Bulanan**, **Pengeluaran per Departemen**, **Pengambilan per Karyawan**, **Penggunaan Produk**, **Stok Masuk**, **Saldo Persediaan**, **Pergerakan Stok**.

- Semua peran melihat laporan; **hanya Super Admin dan Admin ATK yang dapat mengekspor** (dicek di route handler, bukan hanya tombol).
- Berkas `.xlsx` (ExcelJS): nama perusahaan, judul, periode, filter aktif, waktu & pembuat, header berwarna, format Rupiah, baris total, kolom beku, filter otomatis, sheet ringkasan departemen bila relevan.
- Layar menampilkan 200 baris pertama; Excel memuat semua baris sesuai filter (batas 20.000, ditandai bila terpotong). Setiap ekspor tercatat di audit log.

## Audit log (`/audit-logs`, Super Admin)

Login, perubahan produk & data master, stok masuk, penyesuaian, pengambilan, pembatalan, ekspor laporan, pembuatan pengguna, reset kata sandi. Tidak dapat diubah atau dihapus (trigger + hak akses).

## Pengguna (`/users`, Super Admin)

Tambah pengguna (email, nama, peran, kata sandi sementara), ubah nama/peran/status, reset kata sandi (disampaikan langsung ke pengguna; tidak ada email). Anda tidak dapat mengubah peran/menonaktifkan akun sendiri, dan sistem selalu menyisakan minimal satu Super Admin aktif.

## Pengaturan (`/settings`, Super Admin)

Nama perusahaan untuk header Excel.

## Realtime

Indikator **Live** di header menandakan koneksi aktif. Saat pengguna lain mencatat stok masuk, pengambilan, atau pembatalan, halaman terbuka (Dashboard, Stok, Riwayat, Produk) memuat ulang otomatis. Data tetap bersumber dari PostgreSQL; Realtime hanya pemicu penyegaran dan tunduk pada RLS.

## Mengubah kebijakan peran

Mengizinkan Admin ATK melakukan penyesuaian stok: ubah `is_super_admin()` menjadi `can_manage()` pada `fn_adjust_stock` (database), `requireRole` di `web/src/app/(app)/inventory/actions.ts`, aturan di `web/src/lib/permissions.ts`, dan kondisi tombol di `inventory/page.tsx`.
