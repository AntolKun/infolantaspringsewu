#!/usr/bin/env bash
# Membuat lilin-release.tar.gz: semua yang dibutuhkan server, tanpa node_modules, data, rahasia, dan berkas sumber peta mentah.
# Jalankan dari mana saja (Git Bash di Windows juga bisa):  bash deploy/make-release.sh
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=lilin-release.tar.gz

for f in valhalla/custom_files/valhalla_tiles.tar valhalla/custom_files/admins.sqlite valhalla/custom_files/valhalla.json tiles/lampung.pmtiles; do
  [ -f "$f" ] || { echo "Berkas wajib tidak ditemukan: $f" >&2; exit 1; }
done

tar czf "$OUT" \
  --exclude='node_modules' --exclude='dist' --exclude='.git' --exclude='*.log' \
  --exclude='server/uploads' --exclude='server/backups' --exclude='server/.jwt_secret' \
  --exclude='deploy/data' --exclude='deploy/.env' \
  --exclude='valhalla/custom_files/sumatra.osm.pbf' --exclude='valhalla/custom_files/valhalla_tiles' \
  --exclude='tiles/pmtiles-cli' --exclude="$OUT" \
  .dockerignore app admin server deploy valhalla tiles

echo "Selesai: $OUT ($(du -h "$OUT" | cut -f1))"
echo "Isi:"
tar tzf "$OUT" | grep -vE '/$' | grep -E '(valhalla|tiles)/' | head
