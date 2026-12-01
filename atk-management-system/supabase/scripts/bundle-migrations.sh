#!/usr/bin/env bash
# Menggabungkan semua migrasi (berurutan) menjadi satu berkas: supabase/setup_all.sql
# Dipakai bila Anda menerapkan skema lewat Supabase SQL Editor (tanpa Supabase CLI).
# Jalankan ulang skrip ini setiap kali menambah/mengubah berkas di supabase/migrations/.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="setup_all.sql"
{
  echo "-- ====================================================================="
  echo "-- ATK Management System — SETUP DATABASE LENGKAP (semua migrasi berurutan)"
  echo "-- DIBUAT OTOMATIS oleh scripts/bundle-migrations.sh — jangan diedit manual."
  echo "-- Tempel seluruh isi berkas ini di Supabase → SQL Editor → Run."
  echo "-- JANGAN jalankan di proyek yang sudah berisi data (gunakan migrasi satu per satu)."
  echo "-- ====================================================================="
  for f in migrations/*.sql; do
    echo
    echo "-- ---------------------------------------------------------------------"
    echo "-- $(basename "$f")"
    echo "-- ---------------------------------------------------------------------"
    cat "$f"
    echo
  done
} > "$OUT"
echo "Dibuat: supabase/$OUT ($(wc -l < "$OUT") baris, dari $(ls migrations/*.sql | wc -l) migrasi)"
