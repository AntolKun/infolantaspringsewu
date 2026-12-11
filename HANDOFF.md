# Serah-terima proyek (baca ini dulu di sesi baru)

Tidak berisi rahasia. Password, token, dan alamat server **tidak** ditulis di sini; ambil dari Termius / password manager.

## Apa ini
Web app peta peringatan untuk **Operasi Lilin** (Satlantas Kab. Pringsewu, cakupan seluruh Lampung). Fokus HP, tanpa instal.
Alamat publik: **https://infolantaspringsewu.id** (aplikasi user), `/admin/` (panel admin), `/api/health`.

## Status (per 10 Des 2026, hari peluncuran produksi)
- **Online** di server kantor (VM `cctvsiger`, Ubuntu 24.04, 8 vCPU/32 GB) lewat Cloudflare Tunnel bernama `lilin` (tanpa Zero Trust). Folder server: `/opt/lilin`. SSH dari luar lewat IP publik (IP 172.16.x hanya jaringan dalam); perintah Docker butuh `sudo`.
- Sudah diuji di HP sungguhan (4 Des): banner, getar, suara peringatan (~90 m), pencarian, navigasi, admin. **Belum diuji di jalan** (rencana 11 Des pagi) dan belum diuji dengan koridor asli (data koridor dari lantas rencananya masuk Jumat 11 Des).
- Fitur jadi: marker + peringatan suara tanpa mulai navigasi, navigasi belokan berbahasa Indonesia, koridor macet + rute alternatif + tawaran YES/NO, status jalan (lancar/padat/macet/tutup), admin bergaya Metronic, backup otomatis + pemantauan uptime, peta lokal (PMTiles).
- **Ditambah 9–10 Des** (semua sudah di server, commit sampai `e4457d8`):
  - **Layer lalu lintas** (tile TomTom lewat proxy server `/api/traffic/{z}/{x}/{y}`): tombol "Lalu lintas" di aplikasi, cache 3 menit, hanya Lampung zoom 9–16, batas tile harian 40.000 (`TRAFFIC_TILE_DAILY_CAP`), dimatikan otomatis bila tile gagal berturut-turut. Dinyalakan di admin → Pengaturan. Butuh `TOMTOM_KEY` di `deploy/.env` (jangan di Git).
  - **Status jalan otomatis** (TomTom flow): pemantau di server (`trafficwatch.js`) menarik kecepatan per koridor dan jalur alternatif ikut ditarik bila koridor tidak lancar; batas panggilan harian `TRAFFIC_DAILY_CAP` (2.400). Aturan: manual yang masih berlaku > otomatis yang segar (< 30 menit) > "belum dipantau" (abu-abu putus-putus). Operator tetap menandai manual (admin → Status Jalan); itu selalu menang. Jalur alternatif **selalu ditawarkan** walau ikut padat/macet atau belum dipantau; hanya dilewati bila ditandai "tutup". Belum terbukti akurat di Lampung saat jam sibuk (data uji hanya malam hari); bisa dimatikan lewat centang di Pengaturan.
  - **Pencarian tempat bisa dipilih**: Photon atau TomTom Search (admin → Pengaturan), dengan cadangan otomatis ke yang lain bila gagal, cache 10 menit, batas TomTom 1.500/hari (`TRAFFIC_SEARCH_DAILY_CAP`). Hasil tidak dibatasi Lampung (rute Valhalla hanya Sumatra).
  - **Mapbox** sebagai sumber peta (token publik `pk.` saja; `sk.` ditolak). Belum diuji dengan token sungguhan.
  - **PWA**: bisa dipasang (manifest, ikon dari `images/`, service worker hanya cangkang dan `/assets`; `/api`, peta, foto tidak disimpan). **Splash wajib** 3,5 detik setiap dibuka/dimuat ulang (`SPLASH_MS` di `app/src/main.tsx`; gambar tegak/mendatar). Atribusi peta diringkas jadi ikon "i" (tulisan Leaflet dihapus; atribusi OSM tetap ada demi lisensi).
  - **Titik bawaan Pringsewu** (32 titik: 11 SPBU, 6 rumah sakit, 1 terminal, 8 bengkel, 3 rawan laka, 2 rawan macet, 1 rawan banjir; data dari paparan unit + Google Maps): `docker compose ... exec api node src/import-pois.js [--refresh]` (aman diulang; data di `server/src/data/titik-bawaan.json`). `--refresh` menyamakan titik yang sudah ada dengan data (koordinat, radius, teks suara, deskripsi). Pertashop sengaja tidak ditampilkan. Koordinat SPBU dibaca dari halaman Google Maps (JSON Gemini awal meleset hingga 4 km). Koordinat bengkel Oto 2000, Sumber Rejeki, dan Hasbi (hasil pencarian Google) sudah dikonfirmasi benar oleh pemilik proyek.
- **Suara peringatan**: radius 500 m untuk rawan laka/macet/banjir, 300 m untuk lainnya. Kalimat: "Dalam N meter, ada <teks suara atau judul>". Tahap 2 (±120 m): "<nama> di sebelah kiri/kanan" bila bergeser ≥12 m dari jalur (tidak untuk kategori Rawan*). Kolom `announce=false` (bengkel) = hanya tampil di peta, tanpa suara.
- **Layar mati**: audio senyap + Media Session menjaga GPS/suara (`app/src/keepAlive.ts`); belum terbukti di semua HP, solusi pasti = app native.

## Arsitektur singkat
React 19 + Vite + TS + Tailwind v4 (`app/` user, `admin/` admin) · server Node/Hono (`server/`) · Postgres 16 · Valhalla (routing, data Sumatra) · Caddy · cloudflared.
Produksi: `deploy/docker-compose.prod.yml` (panduan lengkap: `deploy/README.md`). Dev lokal: `docker-compose.yml` (db + valhalla), `npm --prefix server run dev`, `npm --prefix app run dev` (5174), `npm --prefix admin run dev` (5173, `/admin/`). Password admin dev lokal: `development` (JANGAN dipakai di server).
Tes: `npm --prefix server test` (49, 5 dilewati karena butuh DB), `npm --prefix app test` (24).

## Berkas yang TIDAK ada di Git (perlu disalin terpisah)
- `tiles/lampung.pmtiles` (71 MB) dan `valhalla/custom_files/*` (±410 MB): ada di server `/opt/lilin` dan di `lilin-release.tar.gz` (dibuat `bash deploy/make-release.sh`).
- `deploy/.env` di server (DB_PASSWORD, JWT_SECRET, ADMIN_PASSWORD): simpan di password manager.
- Data asli (marker, koridor, foto): di database server; unduh backup dari panel admin (Backup).

## Cara memperbarui server
Untuk perubahan kode saja: `git archive --format=tar.gz -o lilin-kode.tar.gz HEAD` (di laptop, berkas ini diabaikan Git), `scp` ke server, lalu di server
`cd /opt/lilin && tar xzf ~/lilin-kode.tar.gz && cd deploy && sudo docker compose -f docker-compose.prod.yml up -d --build`.
(Frontend dibangun di layanan `web`, server di `api`; membangun hanya `api` **tidak** memperbarui admin/aplikasi.)
Untuk rilis lengkap termasuk peta dan data routing: `bash deploy/make-release.sh`, unggah, ekstrak di `/opt/lilin` (data dan `.env` tidak tertimpa), lalu
`sudo docker compose -f deploy/docker-compose.prod.yml up -d --build`. Tunnel berjalan terpisah (`docker ps` → `lilin-tunnel`, `--restart unless-stopped`); kredensialnya di `/opt/lilin/deploy/data/cloudflared`.

## Yang masih terbuka (urut prioritas)
0. **Sebelum/di sekitar peluncuran (10–11 Des)**: isi data asli (koridor dan jalur alternatif dari lantas, marker resmi; hapus marker uji "rest"); password admin kuat (sementara dibiarkan); tes jalan naik motor; operator paham admin → Status Jalan; backup segar (`scripts\pull-backups.ps1`); uji notifikasi UptimeRobot; cek meter kuota TomTom di Pengaturan; baca syarat layanan TomTom (tampil publik, cache, Search) dan HERE bila dipakai.
1. **Pencarian**: Photon publik (komoot) sempat padam 10 Des (502 setelah 53 detik), jadi ada TomTom Search sebagai pilihan/cadangan (lihat di atas). Tetap masuk akal: Photon sendiri di server supaya tidak bergantung pihak luar. Google Places gugur (**Google API belum tersedia**). Pencarian tanpa hasil dicatat di `search_misses` (admin → "Pencarian Gagal").
1b. **Ide yang belum dikerjakan**: HERE sebagai sumber status koridor (satu panggilan per koridor, batas bulanan 4.900 dari 5.000 gratis, filter segmen sesuai geometri koridor); label sumber status; batas per-IP untuk jaringan seluler (CGNAT); admin terpisah per Polres; splash khusus iOS (apple-touch-startup-image).
2. ~~Cache Rules Cloudflare~~ **Selesai 5 Des** (3 aturan, urutan penting; lihat `deploy/README.md` langkah 7). Uji beban sampai 100 pengguna serentak: 0 error.
3. ~~UptimeRobot~~ **Selesai 5 Des**: monitor HTTP `/api/health` tiap 5 menit, notifikasi email ke akun pemilik. (Akun UptimeRobot milik pengguna; belum ada monitor untuk halaman utama.)
4. Tutup/batasi ESXi (port 8022) dan SSH (port 22) dari internet; kunci SSH, fail2ban.
5. Salin backup ke luar server secara berkala: **sudah ada skrip** `scripts/pull-backups.ps1` (kunci SSH khusus `~/.ssh/satlantas_backup`, tarikan pertama 5 Des ke `salinan-backup/`, 3 berkas). Masih manual; belum dijadwalkan. Di laptop baru, kunci dan folder ini perlu dibuat/disalin ulang. Catatan: per 5 Des backup server hanya berisi 1 marker uji dan 0 koridor (data asli belum diisi).
6. Jadwalkan reboot server (kernel); **jangan** `do-release-upgrade` sebelum Lilin.
7. Bersihkan data uji (marker "TES - hapus"), pastikan password admin server kuat, isi data Pringsewu asli.
8. Uji beban; uji lanjutan di HP lain/merek lain, layar terkunci, baterai, uji berkendara; mode Google Maps belum diuji dan **tidak bisa diuji sampai ada API key Google** (sementara pakai Leaflet/peta lokal); foto-dalam-backup belum diuji dengan data asli.

## Batas yang sudah disepakati / diketahui
- Web tidak bisa menjamin peringatan saat layar terkunci.
- Foto marker/koridor ikut di backup (zip data.json + uploads/); pulihkan butuh mengetik PULIHKAN.

## Aturan kerja dengan pengguna
- Password/token/kunci **tidak pernah** lewat obrolan; pengguna mengetik sendiri (`read -rs`).
- Perintah server dijalankan pengguna di SSH-nya; AI hanya membaca layar. Perintah hanya-baca dulu; konfirmasi sebelum yang mengubah/membuka akses.
- Bahasa: Indonesia, santai.
