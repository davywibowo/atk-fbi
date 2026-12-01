#!/usr/bin/env bash
# Arsip logis harian (cadangan sekunder di luar backup bawaan Supabase).
# Pemakaian:  DATABASE_URL="postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres" ./backup.sh
# Jadwalkan dengan cron, mis. setiap hari 02:00:  0 2 * * * /path/backup.sh >> /var/log/atk-backup.log 2>&1
set -euo pipefail

: "${DATABASE_URL:?Isi DATABASE_URL (connection string Postgres, gunakan koneksi langsung/session pooler)}"
OUT="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${RETENTION_DAYS:-30}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$OUT"

# 1) Data & skema aplikasi (schema public)
pg_dump "$DATABASE_URL" --schema=public --no-owner --no-privileges -Fc -f "$OUT/atk-public-$STAMP.dump"

# 2) Akun login (diperlukan agar profil dapat dipulihkan ke proyek baru)
pg_dump "$DATABASE_URL" --data-only --no-owner -Fc \
  -t auth.users -t auth.identities -f "$OUT/atk-auth-$STAMP.dump"

# 3) Verifikasi berkas dapat dibaca
pg_restore --list "$OUT/atk-public-$STAMP.dump" > /dev/null
pg_restore --list "$OUT/atk-auth-$STAMP.dump" > /dev/null

# 4) Hapus arsip lama
find "$OUT" -name 'atk-*.dump' -mtime +"$KEEP_DAYS" -delete

echo "Backup selesai: $OUT/atk-*-$STAMP.dump"
echo "PENTING: simpan salinan di lokasi terpisah (bukan hanya di server yang sama) dan enkripsi — berkas berisi data karyawan."
