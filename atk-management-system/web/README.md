# Aplikasi Web

Next.js 15 (App Router) + TypeScript + Tailwind CSS 4. Panduan setup lengkap: [../docs/SETUP.md](../docs/SETUP.md).

## Perintah

```bash
npm install          # pasang dependensi
npm run dev          # pengembangan (http://localhost:3000)
npm run typecheck    # pemeriksaan tipe TypeScript
npm run lint         # ESLint
npm run build        # build produksi
npm run start        # jalankan hasil build
```

Salin `.env.example` menjadi `.env.local` dan isi tiga variabel Supabase (lihat SETUP.md).

## Struktur `src/`

```
src/
├── middleware.ts            Sesi, profil aktif, aturan route per peran
├── app/
│   ├── login/               Halaman & aksi login (publik)
│   └── (app)/               Semua halaman terproteksi
│       ├── dashboard/  inventory/  withdrawals/  history/  reports/
│       ├── products/  categories/  departments/  employees/
│       ├── users/  audit-logs/  settings/  profile/  forbidden/
├── components/              AppShell, tabel/daftar master, grafik, autocomplete, modal, Realtime
└── lib/
    ├── supabase/            Klien browser, server (RLS), admin (service role, server-only)
    ├── schemas/             Validasi zod (produk, stok, pengambilan)
    ├── permissions.ts       Peta route → peran
    ├── auth.ts              getSessionProfile, requireRole
    ├── reports.ts  excel.ts Laporan dan ekspor ExcelJS
    └── …                    format, tanggal WIB, label, util
```

## Aturan penting

- **Setiap Server Action yang mengubah data wajib memanggil `requireRole([...])` di awal.** Menyembunyikan menu bukan keamanan.
- Perubahan stok **hanya** lewat fungsi RPC database; jangan `update` kolom `current_stock` langsung.
- `SUPABASE_SERVICE_ROLE_KEY` hanya dipakai di `lib/supabase/admin.ts` (ditandai `server-only`); jangan beri awalan `NEXT_PUBLIC_`.
- `next.config.ts` menandai `exceljs` sebagai `serverExternalPackages` agar ekspor `.xlsx` stabil.
- Tipe database belum digenerate. Opsional, untuk tipe lebih ketat: `npx supabase gen types typescript --project-id <ref> > src/lib/database.types.ts`.
- Next.js 16: ganti nama `src/middleware.ts` → `src/proxy.ts` dan fungsi `middleware` → `proxy`.
