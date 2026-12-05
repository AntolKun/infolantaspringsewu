# Panduan Deploy

Untuk server Ubuntu 24.04 dengan Docker. Aplikasi berjalan sebagai 4 kontainer (database, routing, API, web) yang
dibatasi CPU/RAM-nya, dan **tidak menyentuh** layanan lain di server itu (mis. nginx di port 80, Postgres bawaan).
Tidak ada port yang dibuka ke internet: akses publik lewat tunnel Cloudflare (koneksi keluar saja).

## 0. Sebelum mulai

- **Ambil snapshot VM dari ESXi** sebelum mengubah disk atau memasang apa pun. Itu jaring pengaman termurah.
- Server meminta **reboot** (pembaruan kernel). Jadwalkan di luar jam penting, **jangan** menjalankan `do-release-upgrade` sebelum Lilin.
- Antarmuka ESXi yang terbuka ke internet (port 8022) sebaiknya ditutup atau dibatasi dengan VPN/IP tertentu. Itu di luar aplikasi ini, tapi berisiko.
- Perintah Docker di bawah memakai `sudo` karena akun belum masuk grup `docker`.
- **Tunnel Cloudflare butuh koneksi keluar ke port 7844 (TCP/UDP)**, bukan port 443 saja. Firewall kantor kadang memblokirnya. Uji dari server:
  `timeout 5 bash -c '</dev/tcp/region1.v2.argotunnel.com/7844' && echo terbuka`. Bila diblokir, lihat jalur cadangan lewat penerusan port 443.

## 1. Perluas disk (disarankan, sekali saja)

Ubuntu baru memakai 48 GB dari disk 750 GB. Setelah snapshot:

```bash
sudo apt install -y cloud-guest-utils
sudo growpart /dev/sda 3
sudo pvresize /dev/sda3
sudo lvextend -r -L 200G /dev/ubuntu-vg/ubuntu-lv
df -h /
```

`-L 200G` menyisakan sisanya untuk keperluan lain; ubah sesuai kebutuhan.

## 2. Buat paket rilis (di komputer pengembangan)

```bash
bash deploy/make-release.sh
```

Hasilnya `lilin-release.tar.gz` (±230 MB), berisi kode, tile routing yang sudah jadi, dan peta lokal.
Tidak berisi rahasia, `node_modules`, atau data.

## 3. Unggah dan ekstrak di server

Unggah `lilin-release.tar.gz` ke server lewat SFTP, lalu:

```bash
sudo mkdir -p /opt/lilin && sudo chown $USER /opt/lilin
mv ~/lilin-release.tar.gz /opt/lilin/ && cd /opt/lilin
tar xzf lilin-release.tar.gz
mkdir -p deploy/data/uploads deploy/data/backups
sudo chown -R 1000:1000 deploy/data     # 1000 = user "node" di dalam kontainer API
```

## 4. Isi pengaturan rahasia

```bash
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
openssl rand -hex 24      # → DB_PASSWORD
openssl rand -hex 32      # → JWT_SECRET
nano deploy/.env          # isi DB_PASSWORD, JWT_SECRET, ADMIN_PASSWORD (min. 12 karakter)
```

## 5. Jalankan

```bash
sudo docker compose -f deploy/docker-compose.prod.yml up -d --build
```

Pertama kali butuh beberapa menit (mengunduh image dan membangun aplikasi). Periksa:

```bash
sudo docker compose -f deploy/docker-compose.prod.yml ps
curl -s localhost:8080/api/health          # → {"ok":true}
curl -sI localhost:8080/ | head -1          # aplikasi user
curl -sI localhost:8080/admin/ | head -1    # admin
sudo docker compose -f deploy/docker-compose.prod.yml logs -f api
```

Login admin: `/admin/`, username `admin`, password = `ADMIN_PASSWORD` dari `.env`.

## 6. Uji dari HP (alamat HTTPS sementara)

GPS di browser hanya berjalan di HTTPS. Tunnel cepat memberi alamat `https://….trycloudflare.com` tanpa akun dan tanpa domain:

```bash
sudo docker compose -f deploy/docker-compose.prod.yml --profile quick up -d tunnel-quick
sudo docker compose -f deploy/docker-compose.prod.yml logs tunnel-quick | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com'
```

Buka alamat itu di HP. **Siapa pun yang tahu alamat acak itu bisa membukanya selama tunnel hidup**, jadi hentikan setelah menguji:

```bash
sudo docker compose -f deploy/docker-compose.prod.yml stop tunnel-quick
```

Yang diuji di HP: izin lokasi, "Aktifkan Peringatan", suara bahasa Indonesia, layar tetap menyala, rute dan panduan belok,
pencarian, jalur alternatif, di beberapa merek HP, dan baterai.

## 7. Alamat tetap dengan domain (tunnel bernama)

Domain harus dikelola di Cloudflare. Di dashboard Cloudflare: **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared**.
Salin token-nya, lalu di **Public Hostname** arahkan domain ke layanan `http://web:8080`
(kosongkan kolom Subdomain bila memakai domain utama; isi, mis. `peta`, bila memakai subdomain).
Bila domain utama sudah punya record A/AAAA/CNAME lama di DNS Cloudflare, hapus dulu record itu (record MX untuk email jangan disentuh).

```bash
nano deploy/.env        # isi TUNNEL_TOKEN
sudo docker compose -f deploy/docker-compose.prod.yml --profile tunnel up -d
```

Aturan cache (Cloudflare → Caching → Cache Rules) supaya bandwidth server hemat:

Cloudflare sudah men-cache `/assets/*` (js/css/font) sendiri. Yang **tidak** di-cache tanpa aturan: peta `.pmtiles` (ekstensinya tidak dikenal)
dan data publik API. Buat 3 aturan ini, **urutannya penting**: di Cache Rules aturan yang **lebih bawah menimpa** yang di atas
(sudah terpasang di Cloudflare per 5 Des 2026, urutan 1 → 3):

1. **Peta.** `starts_with(http.request.uri.path, "/tiles/")` → **Eligible for cache**, Edge TTL **Use cache-control header if present, bypass cache if not** (server: 1 hari).
2. **Data publik.** `http.request.uri.path in {"/api/markers" "/api/corridors" "/api/categories" "/api/settings"}` → **Eligible for cache**,
   Edge TTL **Use cache-control header if present, bypass cache if not** (server: 15 detik), dan **Browser TTL: Respect origin TTL**.
   ⚠️ Tanpa Browser TTL ini Cloudflare menulis ulang `max-age=15` menjadi 4 jam, dan HP pengguna menyimpan status macet selama itu.
3. **Admin jangan dicache (harus PALING BAWAH).** `starts_with(http.request.uri.path, "/api/") and http.cookie contains "session="` → **Bypass cache**.
   (Cloudflare mengabaikan `Vary: Cookie`; kalau aturan ini di atas, ia ditimpa aturan 2 dan admin bisa melihat data lama sampai 15 detik.)
4. *(opsional)* `/uploads/*` → **Eligible for cache**, **Use cache-control header if present** (server: 30 hari; foto umumnya sudah di-cache karena ekstensinya `.jpg`/`.png`).

`/api/*` lainnya (login, rute, pencarian, admin) jangan di-cache.

Cek hasilnya (jalankan dua kali; kedua harus `HIT`, dan `Cache-Control` API tetap `max-age=15`, bukan 14400):

```bash
curl -s -o /dev/null -D - https://DOMAIN/api/corridors | grep -iE 'cache-control|cf-cache-status'
curl -s -o /dev/null -D - -H "Range: bytes=0-99" https://DOMAIN/tiles/lampung.pmtiles | grep -i cf-cache-status
curl -s -o /dev/null -D - -H "Cookie: session=x" https://DOMAIN/api/corridors | grep -i cf-cache-status   # harus DYNAMIC (admin tidak dicache)
```

## 7b. Tunnel bernama tanpa dashboard Zero Trust (tanpa kartu)

Dashboard Zero Trust meminta metode pembayaran. Alternatifnya, tunnel dibuat dari server dengan `cloudflared` (hanya butuh akun dan domain di Cloudflare):

```bash
mkdir -p deploy/data/cloudflared && sudo chown 65532:65532 deploy/data/cloudflared
D=/opt/lilin/deploy/data/cloudflared
sudo docker run --rm -it -v $D:/home/nonroot/.cloudflared cloudflare/cloudflared:latest tunnel login          # buka alamat yang tampil di browser, pilih domain, Authorize
sudo docker run --rm -v $D:/home/nonroot/.cloudflared cloudflare/cloudflared:latest tunnel create lilin       # membuat tunnel + berkas kredensial
sudo docker run --rm -v $D:/home/nonroot/.cloudflared cloudflare/cloudflared:latest tunnel route dns lilin infolantaspringsewu.id
```

Lalu buat `config.yml` di folder itu (ganti `ID` dengan nama berkas `.json` yang terbentuk):

```yaml
tunnel: ID
credentials-file: /etc/cloudflared/ID.json
ingress:
  - hostname: infolantaspringsewu.id
    service: http://web:8080
  - service: http_status:404
```

Hapus `cert.pem` setelah selesai (itu kunci untuk mengatur DNS domain; tidak dibutuhkan untuk menjalankan tunnel), lalu jalankan di jaringan Compose:

```bash
sudo rm $D/cert.pem
sudo docker run -d --name lilin-tunnel --restart unless-stopped --network lilin_default \
  -v $D:/etc/cloudflared:ro cloudflare/cloudflared:latest tunnel --no-autoupdate --config /etc/cloudflared/config.yml run lilin
```

## 8. Setelah live

- Di admin: **hapus data contoh** dan **ganti password** (Pengaturan).
- Daftarkan `https://domain-anda/api/health` ke pemantau luar (mis. UptimeRobot).
- **Salin backup ke tempat lain secara berkala.** Backup otomatis ada di `deploy/data/backups/` (di server yang sama; server menyimpan 14 terakhir).
  Dari laptop Windows: `powershell -ExecutionPolicy Bypass -File scripts\pull-backups.ps1` menarik berkas baru ke `salinan-backup/` (di luar Git, tidak pernah menghapus salinan lama).
  Syarat sekali saja: kunci khusus (`ssh-keygen -t ed25519 -f $env:USERPROFILE\.ssh\satlantas_backup -N '""'`), lalu pasang kunci publiknya di server:
  `Get-Content $env:USERPROFILE\.ssh\satlantas_backup.pub | ssh USER@SERVER "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"`.
  Alamat dan user server tidak ada di skrip: isi sekali dengan `setx LILIN_SERVER "alamat"` dan `setx LILIN_USER "user"`, lalu buka PowerShell baru.
  Kunci ini tanpa passphrase (supaya bisa dijadwalkan): enkripsi disk laptop (BitLocker) dan jangan salin kuncinya ke mana pun.
- Jadwalkan reboot untuk pembaruan kernel; semua kontainer menyala sendiri (`restart: unless-stopped`).

## 9. Memperbarui aplikasi

Buat rilis baru (langkah 2), unggah, ekstrak di `/opt/lilin` (data dan `.env` tidak tertimpa), lalu:

```bash
sudo docker compose -f deploy/docker-compose.prod.yml up -d --build
```

## Batas sumber daya

| Layanan | CPU | RAM |
|---|---|---|
| Valhalla (routing) | 3 | 4 GB |
| API | 2 | 1 GB |
| Database | 1,5 | 1 GB |
| Web (Caddy) | 1 | 256 MB |

Batas ini menjaga aplikasi lain di server yang sama. Pantau dengan `sudo docker stats`.

## Masalah umum

- **`permission denied` pada upload foto atau backup:** pastikan `sudo chown -R 1000:1000 deploy/data`.
- **Routing gagal:** `sudo docker compose -f deploy/docker-compose.prod.yml logs valhalla`; pastikan `valhalla/custom_files/valhalla_tiles.tar` ikut terunggah.
- **Lupa password admin:** ubah lewat database atau pulihkan dari backup; ada di panel Backup.
