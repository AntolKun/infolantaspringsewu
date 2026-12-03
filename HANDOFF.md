# Serah-terima proyek (baca ini dulu di sesi baru)

Tidak berisi rahasia. Password, token, dan alamat server **tidak** ditulis di sini; ambil dari Termius / password manager.

## Apa ini
Web app peta peringatan untuk **Operasi Lilin** (Satlantas Kab. Pringsewu, cakupan seluruh Lampung). Fokus HP, tanpa instal.
Alamat publik: **https://infolantaspringsewu.id** (aplikasi user), `/admin/` (panel admin), `/api/health`.

## Status (per 4 Des 2026)
- **Online** di server kantor (VM `cctvsiger`, Ubuntu 24.04, 8 vCPU/32 GB) lewat Cloudflare Tunnel bernama `lilin` (tanpa Zero Trust). Folder server: `/opt/lilin`.
- Sudah diuji di HP sungguhan: banner, getar, suara peringatan (~90 m), pencarian, navigasi, admin.
- Fitur jadi: marker + peringatan suara tanpa mulai navigasi, navigasi belokan berbahasa Indonesia, pencarian se-Lampung, koridor macet + rute alternatif + tawaran YES/NO, status jalan (lancar/padat/macet/tutup), admin bergaya Metronic, backup otomatis + pemantauan uptime, peta lokal (PMTiles).

## Arsitektur singkat
React 19 + Vite + TS + Tailwind v4 (`app/` user, `admin/` admin) · server Node/Hono (`server/`) · Postgres 16 · Valhalla (routing, data Sumatra) · Caddy · cloudflared.
Produksi: `deploy/docker-compose.prod.yml` (panduan lengkap: `deploy/README.md`). Dev lokal: `docker-compose.yml` (db + valhalla), `npm --prefix server run dev`, `npm --prefix app run dev` (5174), `npm --prefix admin run dev` (5173, `/admin/`). Password admin dev lokal: `development` (JANGAN dipakai di server).
Tes: `npm --prefix server test` (30), `npm --prefix app test` (23).

## Berkas yang TIDAK ada di Git (perlu disalin terpisah)
- `tiles/lampung.pmtiles` (71 MB) dan `valhalla/custom_files/*` (±410 MB): ada di server `/opt/lilin` dan di `lilin-release.tar.gz` (dibuat `bash deploy/make-release.sh`).
- `deploy/.env` di server (DB_PASSWORD, JWT_SECRET, ADMIN_PASSWORD): simpan di password manager.
- Data asli (marker, koridor, foto): di database server; unduh backup dari panel admin (Backup).

## Cara memperbarui server
Buat rilis (`bash deploy/make-release.sh`), unggah, ekstrak di `/opt/lilin` (data dan `.env` tidak tertimpa), lalu
`sudo docker compose -f deploy/docker-compose.prod.yml up -d --build`. Tunnel berjalan terpisah (`docker ps` → `lilin-tunnel`, `--restart unless-stopped`); kredensialnya di `/opt/lilin/deploy/data/cloudflared`.

## Yang masih terbuka (urut prioritas)
1. **Pencarian tidak lengkap**: Photon publik (data OSM) tidak punya mis. Katedral Kristus Raja Tanjungkarang. Pilihan yang ditawarkan: (4) catat pencarian gagal di admin, (2) Photon sendiri di server, (1) Google Places sebagai cadangan (butuh kartu kredit), tabel "Tempat" milik sendiri. **Menunggu keputusan pengguna.** Pengguna menegaskan tujuan tidak bisa ditebak, jadi daftar manual saja tidak cukup.
2. Cache Rules Cloudflare (internet kantor ±40 Mbps), lihat `deploy/README.md` langkah 7.
3. UptimeRobot di `/api/health`.
4. Tutup/batasi ESXi (port 8022) dan SSH (port 22) dari internet; kunci SSH, fail2ban.
5. Salin backup ke luar server secara berkala; backup otomatis hanya di server yang sama.
6. Jadwalkan reboot server (kernel); **jangan** `do-release-upgrade` sebelum Lilin.
7. Bersihkan data uji (marker "TES - hapus"), pastikan password admin server kuat, isi data Pringsewu asli.
8. Uji beban; uji lanjutan di HP lain/merek lain, layar terkunci, baterai, uji berkendara; mode Google Maps belum diuji; foto-dalam-backup belum diuji dengan data asli.

## Batas yang sudah disepakati / diketahui
- Web tidak bisa menjamin peringatan saat layar terkunci.
- Foto marker/koridor ikut di backup (zip data.json + uploads/); pulihkan butuh mengetik PULIHKAN.

## Aturan kerja dengan pengguna
- Password/token/kunci **tidak pernah** lewat obrolan; pengguna mengetik sendiri (`read -rs`).
- Perintah server dijalankan pengguna di SSH-nya; AI hanya membaca layar. Perintah hanya-baca dulu; konfirmasi sebelum yang mengubah/membuka akses.
- Bahasa: Indonesia, santai.
